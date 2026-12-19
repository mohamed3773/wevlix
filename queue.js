/*
 * Wevlix | SENG 330 | We Pioners
 * queue.js - owns queue storage and migrations.
 *
 * Pages use it through the global object: window.Queue
 *   Queue.list()            -> fresh array of tickets, in issue order
 *   Queue.issue(service)    -> new ticket, or null
 *   Queue.callNext()        -> ticket now "serving", or null
 *   Queue.complete()        -> ticket now "completed", or null
 *   Queue.skip()            -> ticket now "skipped", or null
 *   Queue.subscribe(fn)     -> calls fn() when data changes (this tab or another tab)
 *
 * Extra helpers (not required by the contract): Queue.getError(), Queue.SERVICES
 */
(function () {
  "use strict";

  // ---------- Settings ----------
  var STORAGE_KEY = "wevlix.seng330.v1";
  var SERVICES = ["Student Affairs", "Financial Affairs", "Document Requests",
    "Patient Registration", "Medical Appointments", "Lab Results",
    "Residence Permit Application", "Residence Permit Renewal", "Visa Inquiries"];
  // Older tickets used department names as services.
  var STORED_SERVICES = SERVICES.concat(["Hospital", "Immigration Department"]);
  var STATUSES = ["waiting", "serving", "completed", "skipped"];
  var MINUTES_PER_PERSON = 5;

  var subscribers = [];
  var dataError = "";   // stored data is missing/damaged
  var writeError = "";  // saving to the browser failed
  var banner = null;
  var waitingForPage = false;
  var db=null, cached=null, atomic=null;
  var dbKey='queue', ready=false, updates=null;
  function initialize(){
    if(typeof indexedDB==='undefined')return Promise.resolve();
    return new Promise(function(resolve){
      var open=indexedDB.open('wevlix-queue',1);
      open.onupgradeneeded=function(){open.result.createObjectStore('data');};
      open.onerror=function(){resolve();};
      open.onsuccess=function(){
        db=open.result;
        if(typeof BroadcastChannel==='function'){
          updates=new BroadcastChannel('wevlix-queue');
          updates.onmessage=refresh;
        }
        var tx=db.transaction('data','readwrite'), store=tx.objectStore('data'), req=store.get(dbKey);
        req.onsuccess=function(){
          if(req.result!==undefined){cached=req.result;return;}
          try{cached=localStorage.getItem(STORAGE_KEY);}catch(e){cached=null;}
          store.put(cached,dbKey);
        };
        tx.oncomplete=function(){ready=true;notify();resolve();};
        tx.onabort=function(){db=null;resolve();};
      };
    });
  }
  function refresh(){
    if(!db||!ready)return;
    var tx=db.transaction('data','readonly'), req=tx.objectStore('data').get(dbKey);
    req.onsuccess=function(){cached=req.result??null;notify();};
  }
  var setup=initialize();
  function runAtomic(change){
    return setup.then(function(){
      if(!db){
        if(typeof navigator!=='undefined'&&navigator.locks?.request) return navigator.locks.request(STORAGE_KEY,change);
        return change();
      }
      return new Promise(function(resolve,reject){
        var tx=db.transaction('data','readwrite'), store=tx.objectStore('data'), req=store.get(dbKey), result, work;
        req.onsuccess=function(){
          work={raw:req.result??null,changed:false};
          atomic=work;
          try{
            result=change();
            if(work.changed)store.put(work.raw,dbKey);
          }catch(e){tx.abort();}
          finally{atomic=null;}
        };
        tx.oncomplete=function(){
          cached=work.raw;
          if(work.changed){
            setWriteError('');
            if(updates)updates.postMessage('updated');
            else {try{localStorage.setItem(STORAGE_KEY+'-update',Date.now()+':'+Math.random());}catch(e){}}
          }
          notify();
          resolve(result);
        };
        tx.onabort=function(){setWriteError('Cannot save to browser storage. Please try again.');reject(tx.error||Error('Queue save failed'));};
      });
    });
  }

  // ---------- Visible error message ----------
  function updateBanner() {
    if (typeof document === "undefined") { return; }
    if (!document.body) {
      // The page is still loading: try again when it is ready.
      if (!waitingForPage) {
        waitingForPage = true;
        document.addEventListener("DOMContentLoaded", function () {
          waitingForPage = false;
          updateBanner();
        });
      }
      return;
    }
    var message = writeError || dataError;
    if (!message) {
      if (banner && banner.parentNode) { banner.parentNode.removeChild(banner); }
      banner = null;
      return;
    }
    if (!banner) {
      banner = document.createElement("div");
      banner.setAttribute("role", "alert");
      banner.style.cssText =
        "position:fixed;top:0;left:0;right:0;z-index:9999;padding:10px 14px;" +
        "background:#b3261e;color:#fff;font:bold 14px system-ui;text-align:center;";
      document.body.insertBefore(banner, document.body.firstChild);
    }
    banner.textContent = "Queue storage problem: " + message;
  }

  function setDataError(message) {
    dataError = message;
    if (message) { console.error("[Queue] " + message); }
    updateBanner();
  }

  function setWriteError(message) {
    writeError = message;
    if (message) { console.error("[Queue] " + message); }
    updateBanner();
  }

  // ---------- Checking stored data ----------
  function isCount(n) {
    return typeof n === "number" && isFinite(n) && n >= 0;
  }

  function isValidTicket(t) {
    return !!t && typeof t === "object" &&
      typeof t.id === "string" && /^A-\d{3,}$/.test(t.id) &&
      STORED_SERVICES.indexOf(t.service) !== -1 &&
      STATUSES.indexOf(t.status) !== -1 &&
      isCount(t.ahead) && isCount(t.minutes);
  }

  // Reads and checks the stored queue. Never writes anything.
  // Returns { ok: true/false, tickets: [...] }
  function load() {
    var raw;
    try {
      raw = atomic ? atomic.raw : (db && ready ? cached : localStorage.getItem(STORAGE_KEY));
    } catch (e) {
      setDataError("Cannot read browser storage (" + e.message + ").");
      return { ok: false, tickets: [] };
    }

    if (raw === null) {            // first run: empty queue is normal
      setDataError("");
      return { ok: true, tickets: [] };
    }

    var data;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      setDataError("Saved queue data is damaged (invalid JSON). It was left unchanged.");
      return { ok: false, tickets: [] };
    }

    if (!Array.isArray(data)) {
      setDataError("Saved queue data has the wrong format. It was left unchanged.");
      return { ok: false, tickets: [] };
    }

    var seen = {};
    var servingCount = 0;
    for (var i = 0; i < data.length; i++) {
      var t = data[i];
      if (!isValidTicket(t) || seen[t.id]) {
        setDataError("Saved queue data has an invalid ticket. It was left unchanged.");
        return { ok: false, tickets: [] };
      }
      seen[t.id] = true;
      if (t.status === "serving") { servingCount++; }
    }
    if (servingCount > 1) {
      setDataError("Saved queue data has more than one serving ticket. It was left unchanged.");
      return { ok: false, tickets: [] };
    }

    setDataError("");
    return { ok: true, tickets: data };
  }

  // ---------- Saving + notifying ----------
  function notify() {
    var copy = subscribers.slice();
    for (var i = 0; i < copy.length; i++) {
      try { copy[i](); } catch (e) { console.error("[Queue] subscriber error:", e); }
    }
  }

  // Returns true if saved. Notifies subscribers only after a successful save.
  function save(tickets) {
    if(atomic){
      atomic.raw=JSON.stringify(tickets);
      atomic.changed=true;
      return true;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tickets));
    } catch (e) {
      setWriteError("Cannot save to browser storage (" + e.message + ").");
      return false;
    }
    setWriteError("");
    notify();
    return true;
  }

  function copyTicket(t) {
    return { id: t.id, service: t.service, status: t.status, ahead: t.ahead, minutes: t.minutes };
  }

  // ---------- Helpers ----------
  function nextId(tickets) {
    var max = 0;
    for (var i = 0; i < tickets.length; i++) {
      var n = parseInt(tickets[i].id.slice(2), 10);
      if (n > max) { max = n; }
    }
    var num = String(max + 1);
    while (num.length < 3) { num = "0" + num; }
    return "A-" + num;
  }

  function findByStatus(tickets, status) {
    for (var i = 0; i < tickets.length; i++) {
      if (tickets[i].status === status) { return tickets[i]; }
    }
    return null;
  }

  // Closes the serving ticket with the given final status.
  function closeServing(finalStatus, expectedId) {
    var state = load();
    if (!state.ok) { return null; }
    var current = findByStatus(state.tickets, "serving");
    if (!current || (expectedId !== undefined && current.id !== expectedId)) { return null; }
    current.status = finalStatus;
    return save(state.tickets) ? copyTicket(current) : null;
  }

  // ---------- Public functions ----------
  function list() {
    return load().tickets.map(copyTicket);
  }

  function issue(service) {
    if (SERVICES.indexOf(service) === -1) { return null; }
    var state = load();
    if (!state.ok) { return null; }

    var ahead = 0; // waiting + serving BEFORE adding the new ticket
    for (var i = 0; i < state.tickets.length; i++) {
      var s = state.tickets[i].status;
      if (s === "waiting" || s === "serving") { ahead++; }
    }

    var ticket = {
      id: nextId(state.tickets),
      service: service,
      status: "waiting",
      ahead: ahead,
      minutes: ahead * MINUTES_PER_PERSON
    };
    state.tickets.push(ticket);
    return save(state.tickets) ? copyTicket(ticket) : null;
  }

  function callNext(expectedId) {
    var state = load();
    if (!state.ok) { return null; }
    if (findByStatus(state.tickets, "serving")) { return null; } // counter is busy
    var oldest = findByStatus(state.tickets, "waiting");         // array is in issue order
    if (!oldest || (expectedId !== undefined && oldest.id !== expectedId)) { return null; }
    oldest.status = "serving";
    return save(state.tickets) ? copyTicket(oldest) : null;
  }

  function complete(expectedId) { return closeServing("completed", expectedId); }
  function skip(expectedId) { return closeServing("skipped", expectedId); }

  function subscribe(callback) {
    if (typeof callback !== "function") { return function () {}; }
    subscribers.push(callback);
    return function unsubscribe() {
      var index = subscribers.indexOf(callback);
      if (index !== -1) { subscribers.splice(index, 1); }
    };
  }

  function getError() { return writeError || dataError; }

  // ---------- Other tabs ----------
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("storage", function (event) {
      // event.key is null when the whole storage was cleared
      if(db&&ready){
        if(event.key===STORAGE_KEY+'-update')refresh();
      }else if (event.key === STORAGE_KEY || event.key === null) { notify(); }
    });
  }

  window.Queue = {
    list: list,
    issue: issue,
    callNext: callNext,
    complete: complete,
    skip: skip,
    subscribe: subscribe,
    getError: getError,
    runAtomic: runAtomic,
    getReadError: function () { return dataError; },
    SERVICES: SERVICES.slice()
  };
})();
