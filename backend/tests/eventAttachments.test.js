const {test}=require('node:test');
const assert=require('node:assert/strict');
const {resolveAttachments,MAX_BYTES}=require('../src/services/eventAttachments');
const file=(name,bytes)=>({name,data:Buffer.from(bytes).toString('base64')});
test('new files can be retained or removed without exposing their bytes in metadata',()=>{
  const original=resolveAttachments([file('notes.txt','hello')]);
  assert.equal(original.attachments[0].size,5);
  assert.equal(original.attachments[0].data,undefined);
  const retained=resolveAttachments([{id:original.attachments[0].id}],original.attachments,original.attachmentData);
  assert.deepEqual(retained,original);
  assert.deepEqual(resolveAttachments([],original.attachments,original.attachmentData),{attachments:[],attachmentData:[]});
});
test('rejects foreign IDs, executable files, invalid image signatures and traversal',()=>{
  for(const items of [[{id:'foreign'}],[file('a.html','hello')],[file('a.png','not a png')],[file('../a.txt','hello')],[{name:'a.txt',data:'!!!'}]])assert.throws(()=>resolveAttachments(items));
});
test('enforces count and total size',()=>{
  assert.throws(()=>resolveAttachments(Array.from({length:4},()=>file('a.txt','x'))));
  assert.throws(()=>resolveAttachments([file('a.txt',Buffer.alloc(MAX_BYTES)),file('b.txt','x')]));
});
