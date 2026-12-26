package app.naipocket.local;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import java.util.zip.*;

/** Offline regression against the exact production archive implementation. */
public final class PortableBackupArchiveCheck {
    private static final String MANIFEST="manifest.json", CHECKSUMS="checksums.txt", PHOTO="files/000001.bin", VIBE="files/000002.bin";
    private static final byte[] PNG=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jL0sAAAAASUVORK5CYII=");
    private static final byte[] ENCODING={1,2,3,4};

    private static void check(boolean condition,String description){
        if(!condition)throw new AssertionError(description);
    }
    private static String id(){return UUID.randomUUID().toString();}
    private static Map.Entry<String,String> move(String from,String to){return new AbstractMap.SimpleImmutableEntry<>(from,to);}
    private static void expectIo(String message, Throwing operation) throws Exception {
        try{operation.run();}
        catch(IOException error){
            check(error.getMessage().contains(message),"Expected "+message+", got "+error.getMessage());return;
        }
        throw new AssertionError("Expected an IOException: "+message);
    }
    @FunctionalInterface private interface Throwing { void run() throws Exception; }
    private static byte[] bytes(String value){return value.getBytes(StandardCharsets.UTF_8);}
    private static byte[] zip(Map<String,byte[]> entries,String comment) throws IOException {
        ByteArrayOutputStream sink=new ByteArrayOutputStream();
        try(ZipOutputStream stream=new ZipOutputStream(sink)){
            if(comment!=null)stream.setComment(comment);
            for(Map.Entry<String,byte[]> entry:entries.entrySet()){
                stream.putNextEntry(new ZipEntry(entry.getKey()));stream.write(entry.getValue());stream.closeEntry();
            }
        }
        return sink.toByteArray();
    }
    private static LinkedHashMap<String,byte[]> entries(byte[] bytes) throws IOException {
        LinkedHashMap<String,byte[]> result=new LinkedHashMap<>();
        try(ZipInputStream input=new ZipInputStream(new ByteArrayInputStream(bytes))){
            ZipEntry entry;while((entry=input.getNextEntry())!=null)result.put(entry.getName(),input.readAllBytes());
        }
        return result;
    }
    private static void rejects(File base,byte[] bytes,String message) throws Exception {
        String id=id();
        expectIo(message,()->PortableBackupArchive.extract(base,id,new ByteArrayInputStream(bytes)));
        check(!PortableBackupArchive.session(base,id).exists(),"Failed extraction left a staging directory");
    }
    public static void main(String[] args) throws Exception {
        Path temp=Files.createTempDirectory(Path.of(args[0]),"nai-native-backup-");
        File base=temp.toRealPath().toFile();
        try {
            Path data=base.toPath(), original=data.resolve("originals/fixture.png"), vibe=data.resolve("vibe-cache/fixture.bin");
            Files.createDirectories(original.getParent());Files.createDirectories(vibe.getParent());
            Files.write(original,PNG);Files.write(vibe,ENCODING);

            String exported=id(), imported=id();
            byte[] manifest=bytes("{\"format\":\"fixture\"}");
            Map<String,String> paths=new LinkedHashMap<>();paths.put(PHOTO,"originals/fixture.png");paths.put(VIBE,"vibe-cache/fixture.bin");
            File backup=PortableBackupArchive.create(base,exported,manifest,paths);
            byte[] valid=Files.readAllBytes(backup.toPath());
            Map<String,byte[]> contents=entries(valid);
            check(contents.size()==4&&Arrays.equals(contents.get(MANIFEST),manifest),"Backup entries or manifest changed");
            // The maximum comment makes extraction cross the footer-window wrap boundary.
            PortableBackupArchive.extract(base,imported,new ByteArrayInputStream(zip(contents,"c".repeat(65535))));
            PortableBackupArchive.copy(base,imported,List.of(move(PHOTO,"input-assets/restored.png"),move(VIBE,"vibe-cache/restored.bin")));
            check(Arrays.equals(PNG,Files.readAllBytes(data.resolve("input-assets/restored.png"))),"Image restore changed original bytes");
            check(Arrays.equals(ENCODING,Files.readAllBytes(data.resolve("vibe-cache/restored.bin"))),"Encoding restore changed original bytes");

            rejects(base,Arrays.copyOf(valid,valid.length-14),"Incomplete backup ZIP directory");
            Map<String,byte[]> tampered=new LinkedHashMap<>(contents);
            tampered.put(PHOTO,Arrays.copyOf(PNG,PNG.length+1));
            rejects(base,zip(tampered,null),"Backup checksum mismatch");
            tampered=new LinkedHashMap<>(contents);tampered.put("../originals/fixture.png",bytes("overwrite"));
            rejects(base,zip(tampered,null),"Invalid or duplicate backup entry");
            tampered=new LinkedHashMap<>(contents);tampered.remove(CHECKSUMS);
            rejects(base,zip(tampered,null),"Incomplete backup");
            tampered=new LinkedHashMap<>(contents);tampered.put(CHECKSUMS,bytes(new String(contents.get(CHECKSUMS),StandardCharsets.UTF_8).repeat(2)));
            rejects(base,zip(tampered,null),"Duplicate backup checksum");
            check(Arrays.equals(PNG,Files.readAllBytes(original)),"Invalid ZIP overwrite reached existing file");

            expectIo("Restore media missing or already exists",()->PortableBackupArchive.copy(base,imported,List.of(
                move(PHOTO,"input-assets/partial.png"),move(PHOTO,"originals/fixture.png"))));
            check(!Files.exists(data.resolve("input-assets/partial.png"))&&Arrays.equals(PNG,Files.readAllBytes(original)),"Failed copy did not roll back cleanly");
            expectIo("Invalid restore path",()->PortableBackupArchive.copy(base,imported,List.of(move(PHOTO,"originals/../fixture.png"))));
            expectIo("does not match",()->PortableBackupArchive.copy(base,imported,List.of(move(PHOTO,"input-assets/wrong.webp"))));
            Files.write(PortableBackupArchive.session(base,imported).toPath().resolve(VIBE),new byte[]{4,3,2,1});
            expectIo("Backup checksum mismatch",()->PortableBackupArchive.copy(base,imported,List.of(
                move(PHOTO,"input-assets/partial.png"),move(VIBE,"vibe-cache/damaged.bin"))));
            check(!Files.exists(data.resolve("input-assets/partial.png"))&&!Files.exists(data.resolve("vibe-cache/damaged.bin")),"Damaged staged media left a partial restore");

            String invalid=id();
            expectIo("Invalid backup media entry",()->PortableBackupArchive.create(base,invalid,manifest,Map.of(PHOTO,"originals/../vault")));
            check(!PortableBackupArchive.session(base,invalid).exists(),"Rejected export left its archive");
            check(backup.isFile(),"Restoring damaged input affected the exported archive");
        } finally {PortableBackupArchive.delete(base);}
        check(!Files.exists(temp),"Java fixture cleanup failed");
        System.out.println("PASS Android backup archive: round trip, ZIP footer, checksum and path validation, and copy rollback.");
    }
}
