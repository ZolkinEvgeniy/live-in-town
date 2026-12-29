// Одинаковые ключи и транзакции для постоянного и тестового профиля.
const LearningStore = (() => {
  'use strict';
  const content = {
    exercises:[], topics:['parentId'], entries:['en'], groups:['entryId'], forms:['groupId','en'],
    voices:['entryId'], meanings:['entryId','groupId'], translations:['meaningId','ru'],
    lines:['group'], examples:['meaningId','sourceId'], items:[], options:[], pairs:[], boards:[], excluded:[],
    materials:['exerciseId','meaningId'], synonyms:[], homophones:['meaningId']
  };
  const profile = {
    encounters:['meaningId','sourceId'], progress:['status'], sessions:['state'],
    attempts:['sessionId','meaningId'], results:['sessionId','meaningId','skillId','translationId'],
    skills:['meaningId','exerciseId'], mastery:['meaningId','exerciseId'], state:[]
  };
  const schema = {meta:[], ...content, ...profile};
  const profileTables = Object.keys(profile);

  function open(factory, name = 'town.learning') {
    return new Promise((resolve,reject) => {
      const request = factory.open(name,1);
      request.onupgradeneeded = () => {
        for (const [table,indices] of Object.entries(schema)) {
          const store = request.result.createObjectStore(table,{keyPath:'id'});
          for (const field of indices) store.createIndex(field,field);
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve({run,close:()=>db.close()});
        function run(tables,write,action) {
          return new Promise((done,fail) => {
            const tx = db.transaction(tables,write?'readwrite':'readonly');
            const table = name => tx.objectStore(name);
            const read = req => new Promise((yes,no) => {
              req.onsuccess = () => yes(req.result);
              req.onerror = () => no(req.error);
            });
            let result;
            tx.oncomplete = () => done(result);
            tx.onabort = () => fail(tx.error || Error('Транзакция прервана'));
            // Внутри action ожидаем только запросы этой транзакции.
            Promise.resolve().then(() => action({
              get:(t,id) => read(table(t).get(id)),
              rows:(t,index,key) => read(index ? table(t).index(index).getAll(key) : table(t).getAll()),
              put:(t,value) => table(t).put(value),
              remove:(t,id) => table(t).delete(id),
              clear:t => table(t).clear()
            })).then(value => {result=value;},error => {
              try { tx.abort(); } catch {}
              fail(error);
            });
          });
        }
      };
    });
  }

  // Для предпросмотра храним только профиль. Черновик никогда не меняет каталог игры.
  function temporary(storage,key) {
    let queue = Promise.resolve();
    function run(tables,write,action) {
      const pending = queue.then(async () => {
        const snapshot = JSON.parse(storage.getItem(key) || '{}');
        const maps = new Map(tables.map(t => [t,new Map(snapshot[t])]));
        const result = await action({
          get:(t,id) => maps.get(t).get(id),
          rows:(t,index,key) => [...maps.get(t).values()].filter(v=>!index || v[index]===key),
          put:(t,value) => maps.get(t).set(value.id,value),
          remove:(t,id) => maps.get(t).delete(id),
          clear:t => maps.get(t).clear()
        });
        if (write) {
          for (const [table,rows] of maps) snapshot[table] = [...rows];
          storage.setItem(key,JSON.stringify(snapshot));
        }
        return result;
      });
      queue = pending.catch(()=>{});
      return pending;
    }
    return {run,temporary:true,close(){}};
  }

  async function install(db,catalog) {
    if (db.temporary) return;
    await db.run(['meta',...Object.keys(content)],true,async tx => {
      if ((await tx.get('meta','content'))?.version === catalog.version) return;
      for (const table of Object.keys(content)) {
        tx.clear(table);
        for (const row of catalog.tables[table].values()) tx.put(table,row);
      }
      tx.put('meta',{id:'content',version:catalog.version,locale:catalog.locale,
        dictionaryId:catalog.dictionaryId,storyGroupId:catalog.storyGroupId});
    });
  }
  return {open,temporary,install,profileTables};
})();
if (typeof module !== 'undefined') module.exports = LearningStore;
