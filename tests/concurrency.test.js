import test from 'node:test';import assert from 'node:assert/strict';
import {clone,mergeBoard,changeItem} from '../app.js';
const fixture=()=>({cols:[{id:'p1',name:'Артём',cards:[{id:'c1',title:'Карточка',items:[{id:'a',text:'А',done:false,deadline:''},{id:'b',text:'Б',done:false,deadline:''}]}]}]});
test('independent tasks, new tasks and separate fields merge by stable IDs',()=>{
 const base=fixture(),ours=changeItem(base,'p1','c1','a',{deadline:'2026-12-31'}),theirs=changeItem(base,'p1','c1','b',{done:true});
 theirs.cols[0].cards[0].items.unshift({id:'c',text:'Добавлено параллельно',done:false});
 const result=mergeBoard(base,ours,theirs),items=result.cols[0].cards[0].items;
 assert.equal(items.length,3);assert.equal(items.find(i=>i.id==='a').deadline,'2026-12-31');assert.equal(items.find(i=>i.id==='b').done,true);
 assert.deepEqual(base,fixture());
});
test('conflicting text and deleting an edited task are rejected; duplicate retry is harmless',()=>{
 const base=fixture(),ours=changeItem(base,'p1','c1','a',{text:'Моя версия'}),theirs=changeItem(base,'p1','c1','a',{text:'Другая версия'});
 assert.throws(()=>mergeBoard(base,ours,theirs),/уже изменили/);
 const deleted=clone(base);deleted.cols[0].cards[0].items.shift();assert.throws(()=>mergeBoard(base,deleted,theirs),/уже изменили/);
 assert.deepEqual(mergeBoard(base,ours,ours),ours);
 const otherDeleted=clone(base);otherDeleted.cols[0].cards[0].items.pop();assert.equal(mergeBoard(base,ours,otherDeleted).cols[0].cards[0].items.length,1);
});
test('two additions survive and deletion of a card with new children requires review',()=>{
 const base=fixture(),ours=clone(base),theirs=clone(base);
 ours.cols[0].cards[0].items.push({id:'new-a',text:'Новая А'});theirs.cols[0].cards[0].items.push({id:'new-b',text:'Новая Б'});
 assert.equal(mergeBoard(base,ours,theirs).cols[0].cards[0].items.length,4);
 const deleted=clone(base);deleted.cols[0].cards=[];assert.throws(()=>mergeBoard(base,deleted,theirs),/уже изменили/);
});
