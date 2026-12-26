// A workspace is an editable draft, not a request. Empty prompts, disabled
// characters and inactive reference controls must survive without generating.
// Project only known editor fields; never retain routing/account information,
// embedded image bytes, arbitrary provider responses or unknown metadata.
import { filterAdvancedOverrides } from './parameter-semantics.js';
import { DEFAULT_GENERATION_PARAMS } from './generation-state.js';

const object = value => value && typeof value === 'object' && !Array.isArray(value);
const scalar = value => value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
const pick = (value, fields) => Object.fromEntries(fields.filter(key => Object.hasOwn(value || {}, key) && scalar(value[key])).map(key => [key, value[key]]));
const asset = value => value?.source === 'asset' && typeof value.id === 'string' && /^[a-f0-9-]{16,80}$/i.test(value.id) ? {source:'asset',id:value.id} : null;
const tag = value => typeof value === 'string' ? value : object(value) ? pick(value,['id','text','exactText','weight','enabled','translation','bundle','preserveRaw','raw','originalText','originalExactText','originalWeight','originalOrder']) : null;
const tags = values => Array.isArray(values) ? values.map(tag).filter(value => value !== null) : [];
const legacyGroups = ['scene','camera','style','misc','subject','character','action','quality','artist','other','composition','appearance','clothes','background','lighting','environment'];
const MAX_DRAFT_LENGTH = 4 * 1024 * 1024;

export function sanitizeWorkspaceState(raw) {
  if (!object(raw)) throw new Error('工作区状态无效。');
  const state = pick(raw,['model','prompt','previewPrompt','directMode','promptSyncVersion','promptOrderMode','negativePrompt','seedMode','seed']);
  if (object(raw.groups)) {
    state.groups = Object.fromEntries(legacyGroups.filter(key => Array.isArray(raw.groups[key])).map(key => [key,tags(raw.groups[key])]));
  }
  if (Array.isArray(raw.characters)) state.characters = raw.characters.filter(object).map(character => ({
    ...pick(character,['id','name','enabled','prompt','uc']),
    ...(Array.isArray(character.promptTags) ? {promptTags:tags(character.promptTags)} : {}),
    ...(Array.isArray(character.ucTags) ? {ucTags:tags(character.ucTags)} : {}),
    ...(Array.isArray(character.centers) ? {centers:character.centers.filter(object).map(point => pick(point,['x','y']))} : {})
  }));
  if (object(raw.v4Options)) state.v4Options = pick(raw.v4Options,['useCoords','useOrder','negativeUseOrder','legacyUc']);
  if (object(raw.params)) {
    state.params = pick(raw.params,[...Object.keys(DEFAULT_GENERATION_PARAMS),'imageFormat']);
    state.params.advancedOverrides = filterAdvancedOverrides(raw.params.advancedOverrides || {});
    // Advanced overrides are generation fields, but do not accept arbitrary
    // nested objects (where private metadata could otherwise hide).
    for (const [key,value] of Object.entries(state.params.advancedOverrides)) {
      if (Array.isArray(value)) {
        if (!value.every(scalar)) delete state.params.advancedOverrides[key];
      } else if (!scalar(value)) delete state.params.advancedOverrides[key];
    }
  }
  if (object(raw.imageWorkflow)) {
    const workflow = raw.imageWorkflow;
    state.imageWorkflow = {
      ...pick(workflow,['mode','strength','noise','colorCorrect','enhance','enhanceUpscaleFactor','enhanceTargetWidth','enhanceTargetHeight']),
      baseImage:asset(workflow.baseImage),maskImage:asset(workflow.maskImage),
      inpaintRegion:object(workflow.inpaintRegion) ? pick(workflow.inpaintRegion,['x','y','width','height','sourceWidth','sourceHeight']) : null
    };
  }
  if (object(raw.imageTool)) state.imageTool = pick(raw.imageTool,['type','scale','reqType','prompt','defry']);
  if (object(raw.imageRecovery)) state.imageRecovery = pick(raw.imageRecovery,['status','operation','label','ambiguous','reason','sourceStatus','sourceBytes','maskStatus','maskBytes']);
  if (object(raw.workflowMetadata)) state.workflowMetadata = pick(raw.workflowMetadata,['operation','requestType','sourceStatus','maskStatus','ambiguous','ambiguityReason','enhanceTargetWidth','enhanceTargetHeight','enhanceUpscaleFactor']);
  if (object(raw.referenceControl)) state.referenceControl = {
    ...pick(raw.referenceControl,['mode']),
    precise:Array.isArray(raw.referenceControl.precise) ? raw.referenceControl.precise.filter(object).map(item => ({
      ...pick(item,['type','strength','fidelity']),image:asset(item.image)
    })) : [],
    vibes:Array.isArray(raw.referenceControl.vibes) ? raw.referenceControl.vibes.filter(object).map(item => ({
      ...pick(item,['strength','informationExtracted']),image:asset(item.image),
      ...(typeof item.vibeKey === 'string' && /^[a-f0-9]{64}$/i.test(item.vibeKey) ? {vibeKey:item.vibeKey} : {})
    })) : []
  };
  if (JSON.stringify(state).length > MAX_DRAFT_LENGTH) throw new Error('工作区状态超过 4 MB，请先减少提示词或参数。');
  return state;
}
