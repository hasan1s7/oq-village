const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('perspective hall maps, opens, contains four distinct fictional lenses and council interaction',()=>{
 const ctx={window:{},document:{createElement(){return {width:0,height:0,getContext(){return {putImageData(){},drawImage(){},createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)}},translate(){},scale(){}}}}}},ImageData:class{constructor(data,w,h){this.data=data;this.width=w;this.height=h}}};
 vm.createContext(ctx);for(const path of ['core','data','roster','looks','art','world','interior'])vm.runInContext(fs.readFileSync('js/'+path+'.js','utf8'),ctx);
 const O=ctx.window.OQ,h=O.hallById('perspective');assert.ok(h);assert.ok(O.HALLS.includes(h));assert.equal(O.rosterOf(h.id).filter(e=>e.kind==='lens').length,4);assert.equal(new Set(O.rosterOf(h.id).map(e=>e.n)).size,5);assert.ok(O.keeperEntry(h.id));assert.equal(O.hallOfCase({hallId:h.id}),h);assert.ok(O.hasInterior(h.id));
 const room=O.makeInterior(h);assert.equal(room.interior,h.id);assert.equal(room.npcSpecs.length,5);assert.equal(room.inter.filter(i=>i.kind==='talk').length,5);assert.ok(room.inter.find(i=>i.view?.hallId==='perspective'&&i.view.kind==='ask'));assert.ok(room.inter.find(i=>i.kind==='exit'));assert.ok(room.objects.length>10);
 const world=O.makeWorld([]);assert.ok(world.hallRec(h.id));assert.ok(world.hallRec('nobel'));assert.ok(world.hallRec('chimera'));
 const source=fs.readFileSync('js/ui.js','utf8');assert.ok(source.includes('fictional four-lens council'));assert.ok(source.includes('Only the current conversation is available'));assert.ok(source.includes('Convene the four perspectives'));
});
