import test from 'node:test';
import assert from 'node:assert/strict';
import {changeItem,validDate,validTime,monthDays,shiftDate,validBoard,visibleItems} from '../app.js';
const board={cols:[{id:'person1',name:'Артём',color:'#f55b25',cards:[{id:'card1',title:'Задачи',deadline:'',items:[{id:'task1',text:'Задача без даты',deadline:'',done:false,extra:'preserved'},{id:'task2',text:'Вторая задача',deadline:'2026-12-10',done:true}]}]}]};
test('a saved task can receive, change and clear its deadline while keeping its identity and every other field',()=>{
  const add=changeItem(board,'person1','card1','task1',{deadline:'2026-12-12'});
  const edit=changeItem(add,'person1','card1','task1',{deadline:'2027-01-03'});
  const clear=changeItem(edit,'person1','card1','task1',{deadline:''});
  assert.deepEqual(clear,board);assert.equal(add.cols[0].cards[0].items[0].deadline,'2026-12-12');assert.equal(board.cols[0].cards[0].items[0].deadline,'');
});
test('task IDs survive reordering, editing text and toggling completion',()=>{
  const moved=structuredClone(board);moved.cols[0].cards[0].items.reverse();
  const changed=changeItem(moved,'person1','card1','task1',{text:'Новое название',done:true,deadline:'2027-02-01'});
  assert.deepEqual(changed.cols[0].cards[0].items[0],board.cols[0].cards[0].items[1]);
  const visible=visibleItems(moved.cols[0].cards[0].items,true);assert.equal(visible.length,1);assert.equal(visible[0].index,1);assert.equal(visible[0].item.id,'task1');assert.equal(visibleItems(moved.cols[0].cards[0].items,false).length,2);
  assert.equal(changed.cols[0].cards[0].items[1].id,'task1');assert.equal(changed.cols[0].cards[0].items[1].extra,'preserved');
  assert.throws(()=>changeItem(board,'person1','card1','missing',{deadline:''}));
});
test('calendar uses Monday first, works across December/January and validates leap days',()=>{
  const days=monthDays(2026,11);assert.equal(days.length,42);assert.equal(days[0].date,'2026-11-30');assert.equal(days[1].date,'2026-12-01');assert.equal(shiftDate('2026-12-31',1),'2027-01-01');
  assert.equal(validDate('2028-02-29'),true);assert.equal(validDate('2027-02-29'),false);assert.equal(validDate('2026-02-31'),false);assert.equal(validDate('2026-13-01'),false);assert.equal(validDate(''),true);
  assert.throws(()=>changeItem(board,'person1','card1',0,{deadline:'2026-02-31'}));assert.throws(()=>changeItem(board,'person1','card1',0,{text:' '}));
});
test('an empty board is valid and must never be replaced with automatic default records',()=>{assert.equal(validBoard({cols:[]}),true);assert.equal(validBoard({}),false);assert.equal(validBoard(board),true);});
test('exact time can be added, changed and removed with a deadline; an undated time is rejected',()=>{
 const next=changeItem(board,'person1','card1','task1',{deadline:'2026-12-10',deadlineTime:'15:45'});
 assert.equal(next.cols[0].cards[0].items[0].deadlineTime,'15:45');
 const moved=changeItem(next,'person1','card1','task1',{deadlineTime:'23:59'});assert.equal(moved.cols[0].cards[0].items[0].deadlineTime,'23:59');
 const clear=changeItem(moved,'person1','card1','task1',{deadline:'',deadlineTime:''});assert.equal(clear.cols[0].cards[0].items[0].deadlineTime,'');
 for(const value of ['24:00','12:60','3:00'])assert.equal(validTime(value),false);assert.equal(validTime('00:00'),true);
 assert.throws(()=>changeItem(board,'person1','card1','task1',{deadlineTime:'15:00'}));
});
