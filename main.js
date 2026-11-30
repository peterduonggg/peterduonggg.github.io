/* =========================================================
   Site data. Edit here; every page updates.
   ========================================================= */
var GITHUB_URL = "https://github.com/peterduonggg";   // ← set once your GitHub is ready
var EMAIL = "peter.duonggg@gmail.com";
var LINKEDIN = "https://www.linkedin.com/in/peterduonggg/";
var hasGithub = GITHUB_URL.indexOf("your-username") === -1;

/* play diagrams: x/y in a 100x100 half court. o = offense, x = defense,
   a = arrows [x1,y1,x2,y2,curve], d = dribble path */
function play(spec){
  var s='<svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">'+
    '<g stroke="rgba(255,255,255,.55)" stroke-width="1"><rect x="4" y="4" width="92" height="92" rx="2"/>'+
    '<rect x="34" y="4" width="32" height="38"/><path d="M34 42a16 16 0 0 0 32 0"/>'+
    '<path d="M10 4v20a40 40 0 0 0 80 0V4"/><circle cx="50" cy="12" r="3"/><path d="M44 8h12"/></g>';
  (spec.a||[]).forEach(function(a){
    var mx=(a[0]+a[2])/2+(a[4]||0), my=(a[1]+a[3])/2-(a[4]||0)/2;
    s+='<path d="M'+a[0]+' '+a[1]+' Q'+mx+' '+my+' '+a[2]+' '+a[3]+'" stroke="#cfe05a" stroke-width="1.6" marker-end="url(#ah)"/>';
  });
  (spec.p||[]).forEach(function(a){ s+='<path d="M'+a[0]+' '+a[1]+' L'+a[2]+' '+a[3]+'" stroke="#fff" stroke-width="1.2" stroke-dasharray="2.5 2.5" marker-end="url(#ah2)"/>'; });
  (spec.d||[]).forEach(function(d){ s+='<path d="'+d+'" stroke="#ff7a2f" stroke-width="1.5"/>'; });
  (spec.x||[]).forEach(function(p){ s+='<path d="M'+(p[0]-3)+' '+(p[1]-3)+'l6 6m0-6l-6 6" stroke="rgba(255,255,255,.75)" stroke-width="1.6"/>'; });
  (spec.o||[]).forEach(function(p,i){ s+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r="4.2" stroke="#ff7a2f" stroke-width="1.8" fill="rgba(14,13,13,.6)"/><text x="'+p[0]+'" y="'+(p[1]+2)+'" font-size="5.5" font-family="JetBrains Mono,monospace" fill="#fff" stroke="none" text-anchor="middle">'+(i+1)+'</text>'; });
  s+='<defs><marker id="ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#cfe05a"/></marker>'+
     '<marker id="ah2" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="#fff"/></marker></defs></svg>';
  return s;
}

var PROJECTS = [
  { id:"crm-sync", no:"01", arch:"The Rim Protector", title:"CRM Ownership Sync", rare:"1 of 1", gold:true, status:"Live",
    g:"linear-gradient(140deg,#1f3a36,#2f6e63 30%,#3d2d52 62%,#6d4a1f 92%)",
    pl:{o:[[50,70],[22,40],[78,40]],x:[[50,52],[30,30],[70,30]],a:[[22,40,48,20,-6],[78,40,52,20,6]],p:[[50,70,50,46]]},
    tag:"Sales Ops · Data quality · Apps Script, Sheets, REST API, Claude",
    metrics:[["35/35","locations verified"],["38","changes proposed"],["37 · 1","approved · rejected"],["0","records deleted"]],
    context:"When a multi-site operator buys or sells facilities, the CRM keeps the old owner. Reps pitch the wrong decision-maker, and Finance loses track of open balances when ownership changes.",
    role:"Defined the rules, made every judgment call, and verified the result directly in the CRM. AI did the hands-on engineering.",
    approach:["Reads every location from the operator’s website, including pages the directory missed","Matches each one to the CRM: address and ZIP first, then house number, name and phone","Turns every difference into a card with side-by-side evidence; nothing is written until a person approves","Pushes approved changes through the API or exports a Salesforce Data Loader file, with every write logged and reversible"],
    outcome:"All 35 locations verified in the CRM afterward, billing-hold accounts unchanged field for field, and nothing outside the plan touched. Safe to run daily: decided items are never proposed twice.",
    decision:"Protect billing first. An account with revenue and an open balance is never moved; a new account is created and linked instead. The tool checks this when proposing and again right before it writes.",
    flow:["Read website","Match to CRM","Propose with evidence","Human approves","Write + log"],
    tools:["Apps Script","Google Sheets","REST API","Salesforce Data Loader","Claude"] },

  { id:"scoring-routing", no:"02", arch:"The Floor General", title:"Account Scoring & Routing", rare:"Prospect", status:"In development",
    g:"linear-gradient(140deg,#4a2410,#9a4a1c 32%,#2a3d55 66%,#5c2d4a 94%)",
    pl:{o:[[50,82],[16,46],[84,46],[34,20],[66,20]],x:[[50,64],[24,36],[76,36]],a:[[50,82,18,50,-8],[50,82,82,50,8],[50,82,36,24,-4]],d:["M50 92 l-3 -3 l6 -2 l-6 -2 l3 -3"]},
    tag:"GTM engineering · Lead routing · AI SDR · Clay, n8n, Salesforce, Slack, Claude",
    metrics:[["Fit + intent","account score"],["Rules","based routing"],["AI","first-touch draft"],["Slack","rep alerts"]],
    context:"High-intent accounts get lost in the noise. By the time someone notices a spike in engagement, the moment has passed, or the account went to the wrong rep.",
    role:"Designing the scoring model, routing rules and handoff; building on the AI agents I already use to flag when an account is heating up.",
    approach:["Fit score: industry, size and tech stack against the ideal customer profile","Intent score: triggers like pricing-page visits, content downloads, new hires and funding news","Above the threshold, route by territory and owner, or enroll in the right SDR sequence, with the reason logged","AI drafts the first touch: a Slack note with “why now,” who engaged, and a sample email"],
    outcome:"In development on sample data. Success means reps spend time on accounts that are ready, and every routing decision can be explained afterward.",
    decision:"Keep a person in the loop on the first touch. The agent drafts; the rep decides and sends.",
    flow:["Score fit + intent","Route by rules","Draft first touch","Notify rep"],
    tools:["Clay","n8n","Salesforce","Slack","Claude"] },

  { id:"sports-model", no:"03", arch:"The Sharpshooter", title:"Sports Prediction Model", rare:"Live", status:"Live",
    g:"linear-gradient(140deg,#16331c,#2e6b2c 34%,#1d3e57 66%,#3e2a5c 94%)",
    pl:{o:[[12,26],[50,74],[88,26]],x:[[22,30],[50,56]],a:[[50,74,14,28,-10]],p:[[14,24,46,12]],d:["M50 84 l-3 -3 l6 -2 l-6 -2 l3 -3"]},
    tag:"Analytics · Data pipeline · Scoring · Google Sheets, transcripts, web search, Claude",
    metrics:[["2","leagues: NBA + NFL"],["Daily","auto-grading"],["By source","hit rate"],["Points","confidence score"]],
    context:"Sports analysts make dozens of picks a day across hours of video. There’s no easy way to know whose picks actually hit, or whether “high confidence” means anything.",
    role:"Designed the pipeline, the confidence scoring and the grading rules; built and run it daily.",
    approach:["Pulls the transcripts of daily analyst shows and logs every pick and lean with its reasoning and source","Scores confidence in points, with extra points when a pick is backed by data or several analysts agree","Grades every pick automatically each morning and tracks hit rate by analyst, color-coded at a glance"],
    outcome:"A clean, graded dataset built from unstructured video, across two leagues, updated every day.",
    decision:"Next comes calibration: when the model says 70% confident, do those picks hit about 70% of the time? It’s the same test you’d run on a lead score.",
    flow:["Show transcripts","Extract picks","Score confidence","Auto-grade","Hit rate by source"],
    tools:["Google Sheets","Transcripts","Web search","Claude"] },

  { id:"job-agent", no:"04", arch:"The Workhorse", title:"Job-Search Agent", rare:"Live", status:"Live",
    g:"linear-gradient(140deg,#2c1a46,#5b3596 34%,#1f4a52 68%,#6a3a1c 94%)",
    pl:{o:[[30,80],[70,80],[50,40]],x:[[50,56]],a:[[30,80,48,44,-10],[70,80,52,44,10]],p:[[50,40,50,16]]},
    tag:"AI workflow · Automation · Google Sheets, Docs, Gmail, Claude",
    metrics:[["5","resume tracks"],["1","source of truth"],["Auto","status from inbox"],["Daily","pipeline view"]],
    context:"Tailoring a resume for every role, tracking dozens of applications and remembering who replied is a full-time job of its own.",
    role:"Built and run it end to end, for my own search.",
    approach:["A fact library of approved accomplishments, so every resume pulls the most relevant, accurate points","Tailored versions across five role tracks, from RevOps analyst to GTM systems and AI automation","A Sheets tracker (links, stage, days since applied) that updates itself by scanning my inbox for replies"],
    outcome:"Faster applications with no invented claims, and a live view of every application’s stage.",
    decision:"One source of truth. If a fact isn’t approved in the library, it doesn’t go on a resume.",
    flow:["Job posting","Pull matching facts","Tailored resume","Log in tracker","Inbox updates status"],
    tools:["Google Sheets","Google Docs","Gmail","Claude"] },

  { id:"exec-podcast", no:"05", arch:"The Sixth Man", title:"Executive Daily Briefing", rare:"Pilot", status:"Pilot",
    g:"linear-gradient(140deg,#4a1420,#9a2f40 32%,#2a3354 66%,#5b4a1c 94%)",
    pl:{o:[[84,84],[50,60],[20,34]],x:[[60,50],[30,40]],a:[[84,84,54,62,6],[50,60,24,36,-6]],p:[[20,34,46,14]]},
    tag:"Client project · Automation · AI audio · Make.com, ElevenLabs, Outlook, OneDrive, Claude",
    metrics:[["Daily","delivery"],["0","manual steps"],["5","episode series"],["AI","voice"]],
    context:"A busy CEO gets a dense daily agenda email but rarely has time to read it closely before the day starts.",
    role:"Co-built with a partner: scoped it, wrote the acceptance criteria and built the automation.",
    approach:["Reads the daily agenda email and writes a short briefing: what’s on the calendar, who’s in each meeting, what to prepare","Voices it with AI, saves the MP3 and an episode log to cloud storage, and emails it to the CEO every morning"],
    outcome:"Episode one (calendar and time) runs as a pilot. Four more are planned: meetings to revenue, executive intel, company pulse and a growth radar.",
    decision:"Agree on acceptance criteria in writing before building, then demo one episode before building the rest.",
    flow:["Agenda email","AI writes script","AI voice","Saved + emailed"],
    tools:["Make.com","ElevenLabs","Outlook","OneDrive","Claude"] },

  { id:"agent-suite", no:"06", arch:"The Point Forward", title:"Marketing Agent Suite", rare:"Shipped", status:"Shipped",
    g:"linear-gradient(140deg,#14304f,#2e5f96 34%,#2d4a2a 68%,#5c2d4a 94%)",
    pl:{o:[[50,80],[14,56],[86,56],[30,22],[70,22]],x:[[40,60],[60,60],[50,40]],a:[[50,80,16,58,-6],[50,80,84,58,6],[50,80,32,26,-4],[50,80,68,26,4]]},
    tag:"AI agents · Demand gen · CRM hygiene · Claude, HubSpot, Salesforce, Clay",
    metrics:[["6","AI workflows"],["~50%","more team output"],["SFDC","cross-checked"],["SOP","for every agent"]],
    context:"A lean demand gen team at a B2B fintech was spending most of its week on copy, campaign setup, reporting and CRM cleanup instead of strategy.",
    role:"Designed, built and documented all six workflows, with a written brief for each.",
    approach:["Email copy and sequencing agent: pick the goal, audience and content, and it drafts the full sequence","Content finder: searches the content library for the right asset when a campaign needs one","Performance analysis: leads, conversion and pipeline, with every number cross-checked against Salesforce","Campaign builds and Salesforce data-hygiene audits, each as its own agent"],
    outcome:"About 50% more output from the same team.",
    decision:"Every agent has a written brief and a human check, so speed never comes at the cost of accuracy.",
    flow:["Brief","Agent drafts","Human review","Ship"],
    tools:["Claude Skills","Claude Projects","HubSpot","Salesforce","Clay"] }
];

function mini(p){
  return '<div class="tc mini" data-tilt>'+
    '<div class="tc-in"><div class="side front">'+
      '<div class="foil" style="background:repeating-linear-gradient(125deg,rgba(255,255,255,0) 0 7px,rgba(255,255,255,.05) 7px 8px),'+p.g+'"></div><div class="sheen"></div>'+
      '<span class="no">No. '+p.no+'</span><span class="rar'+(p.gold?' gold':'')+'">'+p.rare+'</span>'+
      '<div class="play">'+play(p.pl)+'</div>'+
      '<div class="lbl"><div class="arch">'+p.arch+'</div><div class="ttl">'+p.title+'</div></div>'+
    '</div></div></div>';
}

/* =========================================================
   Page behaviour
   ========================================================= */
(function(){
  // nav
  var burger=document.querySelector('.burger'), links=document.querySelector('.links');
  if(burger) burger.addEventListener('click',function(){ links.classList.toggle('open'); });
  document.querySelectorAll('[data-gh]').forEach(function(a){ a.href=GITHUB_URL; });

  // home: strip of cards
  var strip=document.getElementById('strip');
  if(strip){ strip.innerHTML=PROJECTS.map(function(p){ return '<a href="projects.html#'+p.id+'" aria-label="'+p.title+'">'+mini(p)+'</a>'; }).join(''); }

  // projects page
  var list=document.getElementById('projlist');
  if(list){
    list.innerHTML=PROJECTS.map(function(p){
      var met=p.metrics.map(function(m){return '<div><b>'+m[0]+'</b><span>'+m[1]+'</span></div>';}).join('');
      var ap='<ul>'+p.approach.map(function(x){return '<li>'+x+'</li>';}).join('')+'</ul>';
      var fl=p.flow.map(function(f,i){return (i?'<i>→</i>':'')+'<span>'+f+'</span>';}).join('');
      var tl=p.tools.map(function(t){return '<span class="tag">'+t+'</span>';}).join('');
      var code = hasGithub ? '<a class="btn lime sm" href="'+GITHUB_URL+'" target="_blank" rel="noopener">View the code <span class="ar">↗</span></a>'
                           : '<span class="btn ghost sm disabled">Code coming soon</span>';
      var st = p.status==='In development' ? 'status dev' : 'status';
      return '<article class="proj rv" id="'+p.id+'">'+
        '<div class="cardcol">'+mini(p)+'</div>'+
        '<div class="summary">'+
          '<div class="k">No. '+p.no+' · '+p.arch+'</div>'+
          '<h2>'+p.title+'<span class="'+st+'">'+p.status+'</span></h2>'+
          '<p class="tl">'+p.tag+'</p>'+
          '<div class="metrics">'+met+'</div>'+
          '<button class="toggle" type="button" aria-expanded="false"><span class="pl">+</span><span class="tx">Open the breakdown</span></button>'+
        '</div>'+
        '<div class="drawer"><div class="clip"><div class="panel">'+
          '<div class="panel-grid">'+
            '<div><h5>Context</h5><p>'+p.context+'</p></div>'+
            '<div><h5>My role</h5><p>'+p.role+'</p></div>'+
            '<div><h5>Approach</h5>'+ap+'</div>'+
            '<div><h5>Outcome</h5><p>'+p.outcome+'</p></div>'+
          '</div>'+
          '<div class="decision"><h5>Key decision</h5><p>'+p.decision+'</p></div>'+
          '<div class="flow">'+fl+'</div>'+
          '<div class="tools">'+tl+'</div>'+
          '<div class="acts">'+code+'</div>'+
        '</div></div></div>'+
      '</article>';
    }).join('');
    list.querySelectorAll('.proj').forEach(function(pr){
      function tog(){ var o=pr.classList.toggle('open'); var b=pr.querySelector('.toggle'); b.setAttribute('aria-expanded',o); b.querySelector('.tx').textContent=o?'Close the breakdown':'Open the breakdown'; }
      pr.querySelector('.toggle').addEventListener('click',tog);
      pr.querySelector('.tc').addEventListener('click',tog);
    });
    if(location.hash){ var t=document.getElementById(location.hash.slice(1)); if(t){ t.classList.add('open'); setTimeout(function(){t.scrollIntoView({block:'start'});},50);} }
  }

  // player card flip
  var pc=document.getElementById('player');
  function flip(){ pc.classList.toggle('flipped'); }
  if(pc){ pc.addEventListener('click',flip); pc.addEventListener('keydown',function(e){ if(e.key==='Enter'||e.key===' '){e.preventDefault();flip();} }); }
  var fb=document.getElementById('flipbtn'); if(fb) fb.addEventListener('click',function(e){ e.preventDefault(); flip(); });

  // holo tilt
  var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches, fine=matchMedia('(hover:hover) and (pointer:fine)').matches;
  var cards=[].slice.call(document.querySelectorAll('.tc'));
  function foil(c,x,y,on){ c.style.setProperty('--mx',x+'%'); c.style.setProperty('--my',y+'%'); c.style.setProperty('--on',on); }
  if(!reduce && fine){
    cards.forEach(function(c){
      c.addEventListener('pointerenter',function(){ c.dataset.hover='1'; });
      c.addEventListener('pointermove',function(e){ var r=c.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
        c.style.setProperty('--ry',((x-.5)*16)+'deg'); c.style.setProperty('--rx',((.5-y)*14)+'deg'); foil(c,x*100,y*100,1); });
      c.addEventListener('pointerleave',function(){ c.dataset.hover=''; c.style.setProperty('--ry','0deg'); c.style.setProperty('--rx','0deg'); foil(c,50,50,0); });
    });
  } else if(!reduce){
    var tk=false; function u(){ var vh=innerHeight; cards.forEach(function(c){ var r=c.getBoundingClientRect(),p=Math.min(1,Math.max(0,(vh-r.top)/(vh+r.height))); foil(c,p*100,100-p*100,.6); }); tk=false; }
    addEventListener('scroll',function(){ if(!tk){tk=true;requestAnimationFrame(u);} },{passive:true}); u();
  }


  // idle tilt: the player card rocks gently so the holo catches the light
  if(!reduce){
    var idle=[].slice.call(document.querySelectorAll('[data-idle]'));
    if(idle.length){
      var t0=performance.now();
      (function loop(now){
        var t=(now-t0)/1000;
        idle.forEach(function(c){
          if(c.dataset.hover==='1') return;
          var r=c.getBoundingClientRect(); if(r.bottom<0||r.top>innerHeight) return;
          var a=Math.sin(t*0.9), b=Math.cos(t*0.6);
          c.style.setProperty('--ry',(a*13)+'deg'); c.style.setProperty('--rx',(b*4)+'deg');
          c.style.setProperty('--mx',(50+a*45)+'%'); c.style.setProperty('--my',(50-b*30)+'%'); c.style.setProperty('--on',.55+.35*Math.abs(a));
        });
        requestAnimationFrame(loop);
      })(t0);
    }
  }

  // copy email
  document.querySelectorAll('[data-copy]').forEach(function(b){
    b.addEventListener('click',function(e){ e.preventDefault(); e.stopPropagation();
      (navigator.clipboard?navigator.clipboard.writeText(EMAIL):Promise.reject()).then(function(){ b.textContent='Copied'; setTimeout(function(){b.textContent='Copy';},1600); },function(){ location.href='mailto:'+EMAIL; }); });
  });

  // reveal
  var io=new IntersectionObserver(function(es){ es.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target);} }); },{threshold:.1});
  document.querySelectorAll('.rv').forEach(function(el){ io.observe(el); });
})();
