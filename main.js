/* =========================================================
   Site data. Edit here; every page updates.
   ========================================================= */
var GITHUB_URL = "https://github.com/peterduonggg";   // ← set once your GitHub is ready
var EMAIL = "peter.duonggg@gmail.com";
var LINKEDIN = "https://www.linkedin.com/in/peterduonggg/";
var hasGithub = GITHUB_URL.indexOf("your-username") === -1;

var PROJECTS = [
  { id:"crm-sync", no:"01", kicker:"Web app · Data quality · Built with AI",
    title:"Keeping the CRM in sync with who actually owns each facility",
    meta:"Google Apps Script · Google Sheets · REST API · Claude · November 2026",
    syn:"When facilities change owners, the CRM keeps the old parent company, so reps pitch the wrong decision-maker. This app reads an operator’s website, matches every location to the CRM and proposes each fix with evidence. Nothing is written until a person approves it.",
    metrics:[["35/35","locations verified in the CRM"],["38","changes proposed"],["37 · 1","approved · rejected"],["0","records deleted"]],
    sections:[
      ["Context","Healthcare facilities change hands often. When an operator buys a building, the CRM still shows the old parent company, so reps call the wrong decision-maker and one facility can end up as two accounts. Fixing it by hand means opening the operator’s website, finding every location and checking each one against the CRM, one record at a time."],
      ["My role","I scoped it, designed the matching rules and the review flow, and built it with Claude writing the Apps Script code, which I tested against the CRM. I also wrote the rules for what the tool may and may not change."],
      ["How it works","It reads every location from the operator’s website and compares it with the CRM. Addresses are normalized first (NW = Northwest), then matched on evidence from strongest to weakest: street and ZIP, house number and ZIP, a near-identical name in the same city, then phone. Each difference becomes a review card: an ownership change, a wrong parent company, a duplicate, a name or address fix, a new facility or a contact update. Approved changes push straight to the CRM, or export as a Salesforce Data Loader file."],
      ["The guardrails","Nothing is written until a person approves that specific change, and the tool re-checks the live record right before every write. An account with revenue or an open balance is never moved: a new account is created and linked instead. Duplicates are retired and point to the record that was kept, never deleted. Every change is logged and can be undone, and a re-run never proposes a decided item twice."],
      ["The part I’d want to be asked about in an interview","Scraping a website is the easy part. The real work is deciding when two records are the same place, and when a difference is actually an error. I’d walk through the matching ladder and why each step needs stronger evidence, and through cases like a PO Box billing address that differs from the website but isn’t wrong, which the tool recommends leaving alone."],
      ["Findings","After pushing, I audited the CRM directly instead of trusting the tool’s own summary. All 35 locations had exactly one active account with the right name, care type and administrator, accounts on billing hold were unchanged field for field, and nothing outside the plan was touched. Of 38 proposed changes, 37 were approved and 1 was rejected."]
    ] },

  { id:"hot-accounts", no:"02", kicker:"In development · GTM engineering", dev:true,
    title:"Getting hot accounts to the right rep while they’re still hot",
    meta:"Claude · Clay · n8n · Salesforce · Slack · In progress",
    syn:"High-intent accounts get lost in the noise. By the time someone notices the spike, the moment has passed or the account went to the wrong rep. This watches engagement, flags the accounts heating up, routes them, and drafts the first touch.",
    metrics:[["2","scores: fit and intent"],["Rules","based routing, every call logged"],["AI","drafted first touch"],["Slack","alert to the rep"]],
    sections:[
      ["Context","Most of the signals that an account is ready to talk already exist: site visits, email clicks, content downloads, new hires, funding news. They sit in different tools, and nobody looks at all of them every day. The result is that sales follows up late, or the wrong rep follows up."],
      ["My role","I’m designing and building it, starting from the AI agents I already use to see changes in account engagement and spot when an account is heating up."],
      ["How it works","A fit score compares an account with the ideal customer profile: industry, size and tech stack. An intent score adds up recent triggers. Accounts over the threshold are routed by territory and account owner, and the rep gets a Slack note explaining why now, who engaged, and a sample first email."],
      ["The guardrails","The agent drafts and the rep decides and sends: nothing goes to a prospect automatically. Every routing decision is logged with its reason, so a rep or manager can always see why an account landed where it did."],
      ["The part I’d want to be asked about in an interview","Where to set the threshold. Too low and reps ignore the alerts; too high and the tool misses the accounts that matter. I’d want to talk about how I’d tune it on real outcomes: meetings booked from routed accounts, how often reps use the drafted email, and time from signal to first touch."],
      ["Status","In development. Success will be measured by meetings booked from routed accounts, how often reps use the drafted email, and the time from signal to first touch."]
    ] },

  { id:"sequence-builder", no:"03", kicker:"Shipped · AI agent · Demand gen",
    title:"Writing full email sequences from a short brief",
    meta:"Claude Skills & Projects · MCP · Content library · 2026",
    syn:"Every nurture meant drafting several emails from a blank page and hunting the content library for the right asset. This agent takes a goal, an audience and the content to use, and returns the full sequence, copy and order included, for a person to review.",
    metrics:[["1","brief in, full sequence out"],["6","AI agent workflows I built, this one included"],["~50%","more team output across the agents"],["0","emails sent without a person’s review"]],
    sections:[
      ["Context","A lean demand gen team at a B2B fintech ran nurtures split by vertical, re-engagement plays and trigger-based emails. Each one meant writing several emails from scratch and searching a content library for the right piece to link. Copy was the bottleneck between a campaign idea and a campaign in market."],
      ["My role","I designed and built it on Claude. I wrote its instructions, chose the options it asks for, wrote the SOP the team follows, and tested and refined the prompts until the drafts were ready to edit rather than rewrite. It was one of six AI agent workflows I built for the team."],
      ["How it works","You pick the goal, the audience and the content to feature. The agent drafts the whole sequence: every email’s copy and the order they go out in. When no piece of content fits, a companion skill searches the content library and suggests the most relevant asset to use."],
      ["The guardrails","It drafts; it never sends. Every sequence is reviewed and edited by a person before it goes into the email platform. It’s told to link only content that exists in the library, and the brief keeps the inputs the same every time, so two people asking for the same thing get comparable drafts."],
      ["The part I’d want to be asked about in an interview","Getting a model to write an email is easy. Getting a sequence that fits the audience and links the right asset took structured inputs instead of an open prompt. I’d want to talk about what I made the user choose up front, and why the content finder is a separate skill instead of part of the writer."],
      ["Findings","Across the six agents, the team’s output rose about 50%. On this one, the change was where the work starts: a sequence now begins as a complete draft that a person edits, not a blank page."]
    ] }
];

var FUN = [
  { id:"exec-podcast", no:"01", kicker:"Freelance build · Automation · AI audio",
    title:"Turning a CEO’s daily agenda into a morning audio briefing",
    meta:"Claude · ElevenLabs · Make.com · Outlook · OneDrive · 2026",
    syn:"A busy CEO gets a dense agenda email every day but rarely has time to read it closely before the day starts. This turns it into a short audio briefing, delivered every morning with no one producing it by hand.",
    metrics:[["Daily","delivery"],["0","manual steps"],["5","episode series planned"],["1","episode live as a pilot"]],
    sections:[
      ["What it does","Every morning it reads the CEO’s agenda email and turns it into a short spoken briefing: what’s on the calendar, who’s in each meeting and what to prepare. The audio lands in his inbox before the day starts."],
      ["How it works","Claude writes the script from the agenda, ElevenLabs voices it, and a Make.com scenario saves the MP3 and an episode log to OneDrive, then emails the CEO with the audio attached when it fits and a OneDrive link every time."],
      ["What I learned","Agreeing acceptance criteria in writing before building gave the pilot a clear definition of done, so the scope couldn’t drift once the client heard the first episode."],
      ["Decisions I made along the way","Demo one episode (calendar and time) before building the rest. Four more are planned: meetings to revenue, executive intelligence, company pulse and a growth radar."]
    ] },

  { id:"sports-model", no:"02", kicker:"Live · Data pipeline · Built with AI",
    title:"Finding out which sports analysts’ picks actually hit",
    meta:"Claude · Google Sheets · YouTube transcripts · 2026",
    syn:"Analysts make dozens of picks a day across hours of video, with no easy way to know whose picks hit or whether “high confidence” means anything. This turns the shows into a scored, graded dataset.",
    metrics:[["528","NBA picks graded"],["22","analysts tracked"],["56%","overall hit rate"],["0.01","correlation, confidence vs. hit"]],
    sections:[
      ["What it does","It pulls the transcripts of daily NBA and NFL analyst shows, logs every pick and lean with its reasoning and source, scores my confidence in it, and grades every pick against final results each morning."],
      ["How it works","Confidence is scored in points, with extra points when an analyst backs a pick with data or when several analysts agree. Hit rate is tracked by analyst and color-coded at a glance: green over 60%, orange 50 to 60%, red under 50%. NFL uses a simpler score based on matchup, injuries and game script."],
      ["What I found","After 528 graded NBA picks the overall hit rate is 56%, and analysts range from about a third of picks hitting to nearly 80%, on small samples. The bigger finding: my confidence score has almost no relationship with whether a pick hits (a correlation of 0.01), and firm bets hit no more often than casual leans (57% vs. 56%). The score isn’t calibrated yet, and that’s exactly what the tracker was built to find out. It’s the same test you’d run on a lead score before trusting it."],
      ["Decisions I made along the way","Log everything, including leans, and tag it, so nothing gets cherry-picked after the fact. Keep the reasoning behind every pick, so a hit or a miss can be traced back to why it was made."]
    ] },

  { id:"job-agent", no:"03", kicker:"Live · AI workflow",
    title:"Running my own job search like a sales pipeline",
    meta:"Claude · Google Sheets · Google Docs · Gmail · 2026",
    syn:"Tailoring a resume for every role, tracking dozens of applications and remembering who replied is a full-time job of its own. This agent handles the repeatable parts and keeps every application’s status current.",
    metrics:[["116","applications tracked"],["31%","got a reply"],["4","base resumes"],["100+","approved facts in the library"]],
    sections:[
      ["What it does","It tailors a resume to each posting from a library of approved facts, logs the application in a tracker, and updates the status automatically when replies arrive."],
      ["How it works","A fact library of confirmed accomplishments feeds every resume, and the agent pulls the points most relevant to each posting. A Google Sheets tracker holds the job link, stage and days since applied, and inbox scanning moves each application forward when a recruiter replies."],
      ["What I found","31% of applications have gotten a reply so far. The fact library turned out to matter as much as the writing: it records which figures must never be used, not just which ones can, so a wrong number never sneaks back onto a resume."],
      ["Decisions I made along the way","One source of truth: if a fact isn’t approved in the library, it doesn’t go on a resume. Track applications like deals, with stages, aging and next steps."]
    ] }
];

function projectHTML(p){
  var met=p.metrics.map(function(m){return '<div><b>'+m[0]+'</b><span>'+m[1]+'</span></div>';}).join('');
  var secs=p.sections.map(function(x){return '<div class="pj-sec"><h5>'+x[0]+'</h5><p>'+x[1]+'</p></div>';}).join('');
  var acts=(p.links||[]).map(function(l){return '<a class="btn lime sm" href="'+l[1]+'" target="_blank" rel="noopener">'+l[0]+' <span class="ar">↗</span></a>';}).join('');
  return '<article class="pj rv" id="'+p.id+'">'+
    '<button class="pj-head" type="button" aria-expanded="false" aria-controls="'+p.id+'-body">'+
      '<span class="pj-no">'+p.no+'</span>'+
      '<span class="pj-kick'+(p.dev?' dev':'')+'">'+p.kicker+'</span>'+
      '<span class="pj-title">'+p.title+'</span>'+
      '<span class="pj-meta">'+p.meta+'</span>'+
      '<span class="pj-syn">'+p.syn+'</span>'+
      '<span class="pj-tog" aria-hidden="true">+</span>'+
    '</button>'+
    '<div class="pj-met">'+met+'</div>'+
    '<div class="pj-body" id="'+p.id+'-body"><div class="pj-clip"><div class="pj-in">'+secs+
      (acts?'<div class="pj-acts">'+acts+'</div>':'')+
    '</div></div></div>'+
  '</article>';
}

/* =========================================================
   Page behaviour
   ========================================================= */
(function(){
  // nav
  var burger=document.querySelector('.burger'), links=document.querySelector('.links');
  if(burger) burger.addEventListener('click',function(){ links.classList.toggle('open'); });
  document.querySelectorAll('[data-gh]').forEach(function(a){ a.href=GITHUB_URL; });

  // project lists (home + projects page)
  function renderList(el,arr){
    if(!el) return;
    el.innerHTML=arr.map(projectHTML).join('');
    el.querySelectorAll('.pj').forEach(function(pj){
      var h=pj.querySelector('.pj-head');
      h.addEventListener('click',function(){ var o=pj.classList.toggle('open'); h.setAttribute('aria-expanded',o); });
    });
  }
  renderList(document.getElementById('plist'),PROJECTS);
  renderList(document.getElementById('funlist'),FUN);
  if(location.hash){ var t=document.getElementById(location.hash.slice(1)); if(t&&t.classList.contains('pj')){ t.classList.add('open'); t.querySelector('.pj-head').setAttribute('aria-expanded','true'); setTimeout(function(){t.scrollIntoView({block:'start'});},60);} }

  // pack opening: tap the sealed pack, it tears open and the card rises out
  var reduceM=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var sc=document.getElementById('showcase'), pack=document.getElementById('pack');
  if(sc&&pack){
    var opened=false; try{ opened=sessionStorage.getItem('packOpened')==='1'; }catch(e){}
    function done(){ sc.classList.remove('sealed','opening'); sc.classList.add('revealed'); pack.hidden=true; }
    if(opened){ done(); }
    pack.addEventListener('click',function(){
      if(!sc.classList.contains('sealed')) return;
      try{ sessionStorage.setItem('packOpened','1'); }catch(e){}
      if(reduceM){ done(); return; }
      sc.classList.add('opening');
      setTimeout(function(){ sc.classList.add('torn'); sc.classList.remove('sealed'); },560);
      setTimeout(function(){ done(); var pl=document.getElementById('player'); if(pl) pl.focus({preventScroll:true}); },1700);
    });
  }

  // player card flip
  var pc=document.getElementById('player');
  var fl=document.querySelector('#flipbtn .fl');
  function flip(){ var f=pc.classList.toggle('flipped'); if(fl) fl.textContent=f?'Flip back to front':'Flip card to see career'; }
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
