const { randomUUID } = require('node:crypto');
const AppError = require('../utils/AppError');

const MAX_FILES = 3;
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = Object.freeze({
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
});
function invalid() { throw new AppError('Invalid attachment or attachment limit exceeded', 400, 'INVALID_ATTACHMENTS'); }
function signatureMatches(ext, b) {
  if (ext === 'png') return b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  if (ext === 'jpg' || ext === 'jpeg') return b[0]===255 && b[1]===216 && b[2]===255;
  if (ext === 'webp') return b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WEBP';
  if (ext === 'gif') return ['GIF87a','GIF89a'].includes(b.toString('ascii',0,6));
  if (ext === 'pdf') return b.toString('ascii',0,5)==='%PDF-';
  if (['zip','docx','xlsx','pptx'].includes(ext)) return b[0]===80 && b[1]===75;
  return true;
}

// A replacement list contains retained IDs and new files. Existing IDs are scoped to this event.
function resolveAttachments(items, existing = [], existingData = []) {
  if (!Array.isArray(items) || items.length > MAX_FILES) invalid();
  const attachments = [], attachmentData = [], ids = new Set();
  let total = 0;
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) invalid();
    let meta, data;
    if (Object.hasOwn(item,'id')) {
      if (Object.keys(item).length !== 1 || typeof item.id !== 'string' || ids.has(item.id)) invalid();
      meta = existing.find(x=>x.id===item.id);
      data = existingData.find(x=>x.id===item.id)?.data;
      if (!meta || typeof data !== 'string') invalid();
      meta = {id:meta.id,name:meta.name,mimeType:meta.mimeType,size:meta.size};
    } else {
      if (Object.keys(item).some(k=>!['name','data'].includes(k))) invalid();
      if (typeof item.name!=='string' || !item.name.trim() || item.name.length>200 || /[\\/\x00-\x1f\x7f]/.test(item.name)) invalid();
      const name=item.name.trim();
      const ext=name.split('.').pop().toLowerCase();
      if (!name.includes('.') || !Object.hasOwn(TYPES,ext)) invalid();
      data=item.data;
      if (typeof data!=='string'||!data.length||data.length>Math.ceil(MAX_BYTES/3)*4||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) invalid();
      const bytes=Buffer.from(data,'base64');
      if (!bytes.length || bytes.toString('base64')!==data || !signatureMatches(ext,bytes)) invalid();
      meta={id:randomUUID(),name,mimeType:TYPES[ext],size:bytes.length};
    }
    ids.add(meta.id);
    total+=meta.size;
    if (total>MAX_BYTES) invalid();
    attachments.push(meta);
    attachmentData.push({id:meta.id,data});
  }
  return {attachments,attachmentData};
}
module.exports={resolveAttachments,MAX_FILES,MAX_BYTES};
