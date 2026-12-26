package app.naipocket.local;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;

/** Private, bounded ZIP interchange. No stored archive path becomes a filesystem path. */
final class PortableBackupArchive {
    static final long MAX_TOTAL = 8L * 1024 * 1024 * 1024;
    static final long MAX_ENTRY = 48L * 1024 * 1024;
    static final long MAX_MANIFEST = 24L * 1024 * 1024;
    static final int MAX_ENTRIES = 60002;
    static final String MANIFEST = "manifest.json", CHECKSUMS = "checksums.txt";
    private static final long RESERVE = 128L * 1024 * 1024;
    private static final long ZIP_OVERHEAD_LIMIT = 32L * 1024 * 1024;

    static boolean validSession(String id) { return id != null && id.matches("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"); }
    static boolean validEntry(String name) { return MANIFEST.equals(name) || CHECKSUMS.equals(name) || (name != null && name.matches("files/[0-9]{6}\\.bin")); }
    static boolean validMediaPath(String path) {
        return path != null && path.matches("(input-assets|vibe-cache|originals|thumbnails|previews)/[a-zA-Z0-9_./-]+")
            && !path.contains("..") && !path.contains("//") && !path.contains("/./") && !path.endsWith("/.") && !path.endsWith("/");
    }
    static File below(File base, String relative) throws IOException {
        File root=base.getCanonicalFile(), file=new File(root,relative).getCanonicalFile();
        if (!file.getPath().startsWith(root.getPath()+File.separator)) throw new IOException("Invalid backup path");
        return file;
    }
    static File session(File base,String id) throws IOException {
        if (!validSession(id)) throw new IOException("Invalid backup session");
        return privatePath(base,"backup-exchange/"+id);
    }
    private static File privatePath(File base,String path) throws IOException {
        File absolute=new File(base.getCanonicalFile(),path), canonical=below(base,path);
        if(!absolute.equals(canonical))throw new IOException("Backup path redirected");
        return canonical;
    }
    private static void mkdir(File dir) throws IOException {
        if (!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory()) throw new IOException("Cannot create backup directory");
    }
    private static File newSession(File base,String id) throws IOException {
        File dir=session(base,id);
        mkdir(dir.getParentFile());
        if(!dir.mkdir())throw new IOException("Cannot create backup session");
        return dir;
    }
    private static void space(File disk) throws IOException {
        if(disk.getUsableSpace()<RESERVE)throw new IOException("Not enough local space");
    }
    private static String hex(byte[] digest) {
        char[] out=new char[digest.length*2];
        final String digits="0123456789abcdef";
        for(int i=0;i<digest.length;i++){out[i*2]=digits.charAt((digest[i]&255)>>>4);out[i*2+1]=digits.charAt(digest[i]&15);}
        return new String(out);
    }
    private static final class Record {
        final String hash; final long size;
        Record(String hash,long size){this.hash=hash;this.size=size;}
        String line(String name){return hash+" "+size+" "+name;}
        boolean same(Record other){return other!=null&&size==other.size&&hash.equals(other.hash);}
    }
    private static Map<String,Record> readChecksums(File dir) throws IOException {
        File index=privatePath(dir,CHECKSUMS);
        if(!index.isFile()||index.length()>limit(CHECKSUMS))throw new IOException("Invalid backup checksums");
        Map<String,Record> records=new HashMap<>();
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(new FileInputStream(index),StandardCharsets.US_ASCII))){
            String line;
            while((line=reader.readLine())!=null){
                String[] parts=line.split(" ",3);
                if(line.length()>100||parts.length!=3||!parts[0].matches("[a-f0-9]{64}")||!parts[1].matches("0|[1-9][0-9]{0,8}")||
                        !validEntry(parts[2])||CHECKSUMS.equals(parts[2])||records.size()>=MAX_ENTRIES-1)
                    throw new IOException("Invalid backup checksums");
                if(records.put(parts[2],new Record(parts[0],Long.parseLong(parts[1])))!=null)throw new IOException("Duplicate backup checksum");
            }
        }
        if(!records.containsKey(MANIFEST))throw new IOException("Missing manifest checksum");
        return records;
    }
    private static Record transfer(InputStream input,OutputStream output,long max,File disk) throws Exception {
        MessageDigest sha=MessageDigest.getInstance("SHA-256");byte[] buf=new byte[65536]; long size=0;int n;
        space(disk);
        while((n=input.read(buf))!=-1){
            size+=n;if(size>max)throw new IOException("Backup size limit exceeded");
            if(size/1048576!=(size-n)/1048576)space(disk);
            sha.update(buf,0,n);output.write(buf,0,n);
        }
        return new Record(hex(sha.digest()),size);
    }
    private static long limit(String name){return MANIFEST.equals(name)?MAX_MANIFEST:CHECKSUMS.equals(name)?8L*1024*1024:MAX_ENTRY;}
    private static void checkMedia(File file,String target) throws IOException {
        if(target.startsWith("vibe-cache/")){
            if(!target.endsWith(".bin")||file.length()==0||file.length()>2L*1024*1024)throw new IOException("Invalid Vibe encoding");
            return;
        }
        byte[] b=new byte[12];int n=0;
        try(InputStream in=new FileInputStream(file)){int part;while(n<b.length&&(part=in.read(b,n,b.length-n))>0)n+=part;}
        boolean png=n>=8&&(b[0]&255)==137&&b[1]=='P'&&b[2]=='N'&&b[3]=='G'&&b[4]==13&&b[5]==10&&b[6]==26&&b[7]==10;
        boolean jpeg=n>=3&&(b[0]&255)==255&&(b[1]&255)==216&&(b[2]&255)==255;
        boolean webp=n==12&&b[0]=='R'&&b[1]=='I'&&b[2]=='F'&&b[3]=='F'&&b[8]=='W'&&b[9]=='E'&&b[10]=='B'&&b[11]=='P';
        if(!(target.endsWith(".png")&&png||target.endsWith(".webp")&&webp||(target.endsWith(".jpg")||target.endsWith(".jpeg"))&&jpeg))
            throw new IOException("Backup media does not match its declared type");
    }
    // ZipInputStream stops at the central directory. File checksums are required
    // but alone would accept a download truncated just after the final entry.
    // Retain the bounded footer window without copying the whole ZIP to disk.
    private static final class ZipTail extends FilterInputStream {
        private final byte[] tail=new byte[22+65535];
        private long bytes;
        ZipTail(InputStream in){super(in);}
        private void count(int n) throws IOException {
            bytes+=n;if(bytes>MAX_TOTAL+ZIP_OVERHEAD_LIMIT)throw new IOException("Backup ZIP is too large");
        }
        @Override public int read() throws IOException {
            int value=in.read();
            if(value>=0){tail[(int)(bytes%tail.length)]=(byte)value;count(1);}
            return value;
        }
        @Override public int read(byte[] buffer,int off,int len) throws IOException {
            int n=in.read(buffer,off,len);
            if(n>0){
                int kept=Math.min(n,tail.length),start=(int)((bytes+n-kept)%tail.length);
                int first=Math.min(kept,tail.length-start);
                System.arraycopy(buffer,off+n-kept,tail,start,first);
                System.arraycopy(buffer,off+n-kept+first,tail,0,kept-first);
                count(n);
            }
            return n;
        }
        private int b(long at){return tail[(int)(at%tail.length)]&255;}
        private int shortAt(long at){return b(at)|(b(at+1)<<8);}
        void finish(int entries) throws IOException {
            byte[] buffer=new byte[65536];long before=bytes;
            while(read(buffer,0,buffer.length)!=-1)if(bytes-before>ZIP_OVERHEAD_LIMIT)throw new IOException("Unexpected data after backup entries");
            for(long at=bytes-22;at>=Math.max(0,bytes-tail.length);at--){
                if(shortAt(at)==0x4b50&&shortAt(at+2)==0x0605&&at+22+shortAt(at+20)==bytes
                    &&shortAt(at+4)==0&&shortAt(at+6)==0&&shortAt(at+8)==entries&&shortAt(at+10)==entries)return;
            }
            throw new IOException("Incomplete backup ZIP directory");
        }
    }
    /** Paths have already been explicitly selected by the portable manifest builder. */
    static File create(File base,String id,byte[] manifest,Map<String,String> files) throws Exception {
        if(manifest.length>MAX_MANIFEST||files.size()>MAX_ENTRIES-2)throw new IOException("Backup manifest is too large");
        File dir=newSession(base,id);
        File output=new File(dir,"backup.zip");long total=0;StringBuilder checksums=new StringBuilder();
        try(ZipOutputStream zip=new ZipOutputStream(new BufferedOutputStream(new FileOutputStream(output)))){
            zip.setLevel(Deflater.NO_COMPRESSION);
            zip.putNextEntry(new ZipEntry(MANIFEST));Record m=transfer(new ByteArrayInputStream(manifest),zip,MAX_MANIFEST,dir);zip.closeEntry();
            total+=m.size;checksums.append(m.line(MANIFEST)).append('\n');
            for(Map.Entry<String,String> entry:files.entrySet()){
                String name=entry.getKey(),path=entry.getValue();
                if(!validEntry(name)||!name.startsWith("files/")||!validMediaPath(path))throw new IOException("Invalid backup media entry");
                File input=privatePath(base,path);if(!input.isFile()||input.length()==0||input.length()>MAX_ENTRY)throw new IOException("Media missing or too large");
                if(path.startsWith("vibe-cache/"))checkMedia(input,path);
                zip.putNextEntry(new ZipEntry(name));
                Record r;try(InputStream in=new BufferedInputStream(new FileInputStream(input))){r=transfer(in,zip,Math.min(MAX_ENTRY,MAX_TOTAL-total),dir);}
                zip.closeEntry();total+=r.size;checksums.append(r.line(name)).append('\n');
            }
            byte[] index=checksums.toString().getBytes(StandardCharsets.US_ASCII);
            if(index.length>limit(CHECKSUMS)||total+index.length>MAX_TOTAL)throw new IOException("Backup size limit exceeded");
            space(dir);zip.putNextEntry(new ZipEntry(CHECKSUMS));zip.write(index);zip.closeEntry();
        }catch(Exception e){delete(dir);throw e;}
        return output;
    }
    static long extract(File base,String id,InputStream source) throws Exception {
        File dir=newSession(base,id);
        Map<String,Record> actual=new LinkedHashMap<>();Set<String> seen=new HashSet<>();long total=0;
        ZipTail tail=new ZipTail(new BufferedInputStream(source));
        try(ZipInputStream zip=new ZipInputStream(tail)){
            ZipEntry entry;
            while((entry=zip.getNextEntry())!=null){
                String name=entry.getName();
                if(!validEntry(name)||entry.isDirectory()||!seen.add(name)||seen.size()>MAX_ENTRIES)throw new IOException("Invalid or duplicate backup entry");
                File dest=below(dir,name);mkdir(dest.getParentFile());
                Record r;try(OutputStream out=new BufferedOutputStream(new FileOutputStream(dest))){r=transfer(zip,out,Math.min(limit(name),MAX_TOTAL-total),dir);}
                total+=r.size;zip.closeEntry();
                if(!CHECKSUMS.equals(name))actual.put(name,r);
            }
            if(!seen.contains(MANIFEST)||!seen.contains(CHECKSUMS))throw new IOException("Incomplete backup");
            tail.finish(seen.size());
            Map<String,Record> checks=readChecksums(dir);
            if(checks.size()!=actual.size())throw new IOException("Unverified backup entries");
            for(Map.Entry<String,Record> record:actual.entrySet())
                if(!record.getValue().same(checks.get(record.getKey())))throw new IOException("Backup checksum mismatch");
            return total;
        }catch(Exception e){delete(dir);throw e;}
    }
    /** New media paths only. If any copy fails, remove only files created by this call. */
    static void copy(File base,String id,List<Map.Entry<String,String>> moves) throws Exception {
        File dir=session(base,id);List<File> created=new ArrayList<>();
        Map<String,Record> checks=readChecksums(dir);
        long total=0;
        try{
            for(Map.Entry<String,String> move:moves){
                String entry=move.getKey(),target=move.getValue();
                if(!validEntry(entry)||!entry.startsWith("files/")||!validMediaPath(target))throw new IOException("Invalid restore path");
                File src=privatePath(dir,entry),dest=privatePath(base,target);
                if(!src.isFile()||dest.exists())throw new IOException("Restore media missing or already exists");
                checkMedia(src,target);
                mkdir(dest.getParentFile());
                // Unique path, no overwrite, stage file in the target folder for atomic publication.
                File temp=File.createTempFile("backup-", ".tmp",dest.getParentFile());
                try{
                    try(InputStream in=new BufferedInputStream(new FileInputStream(src));OutputStream out=new BufferedOutputStream(new FileOutputStream(temp))){
                        Record copied=transfer(in,out,Math.min(MAX_ENTRY,MAX_TOTAL-total),dest.getParentFile());
                        if(!copied.same(checks.get(entry)))throw new IOException("Backup checksum mismatch");
                        total+=copied.size;
                    }
                    if(dest.exists()||!temp.renameTo(dest))throw new IOException("Cannot publish restored media");
                    created.add(dest);
                }finally{temp.delete();}
            }
        }catch(Exception e){for(File f:created)f.delete();throw e;}
    }
    static void delete(File root) {
        if(root==null||!root.exists())return;
        // Never descend through links during cleanup, even inside app storage.
        File[] children=null;
        try{if(root.getAbsoluteFile().equals(root.getCanonicalFile()))children=root.listFiles();}catch(IOException ignored){}
        if(children!=null)for(File child:children)delete(child);
        root.delete();
    }
}
