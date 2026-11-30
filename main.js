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
    what:"It reads every location from an operator’s website and compares it with the CRM. Each difference becomes a review card: ownership changes, wrong parent companies, duplicates, name or address fixes, new facilities and contact updates. Approved changes push straight to the CRM, or export as a Salesforce Data Loader file.",
    how:"Addresses are normalized first (NW = Northwest), then matched on evidence from strongest to weakest: street and ZIP, house number and ZIP, a near-identical name in the same city, then phone. Before every write it re-checks the live record. Every change is logged and can be undone, and a re-run never proposes a decided item twice.",
    right:"After pushing, I audited the CRM directly instead of trusting the tool’s summary. All 35 locations had exactly one active account with the right name, care type and administrator, billing-hold accounts were unchanged field for field, and nothing outside the plan was touched.",
    decisions:"Billing comes first: an account with revenue and an open balance is never moved; a new account is created and linked instead. A PO Box billing address that differed from the website wasn’t treated as an error, so the tool suggests rejecting that change. Duplicates are retired and point to the record that was kept, never deleted.",
    code:true },

  { id:"scoring-routing", no:"02", kicker:"In development · GTM engineering", dev:true,
    title:"Getting hot accounts to the right rep while they’re still hot",
    meta:"Clay · n8n · Salesforce · Slack · Claude · In progress",
    syn:"High-intent accounts get lost in the noise. By the time someone notices the spike, the moment has passed or the account went to the wrong rep. This scores accounts on fit and intent, routes the hot ones, and drafts the first touch.",
    metrics:[["2","scores: fit and intent"],["Rules","based routing, logged"],["AI","drafted first touch"],["Slack","alert to the rep"]],
    what:"It watches for engagement signals, scores each account, and sends the ones above the threshold to the right rep or SDR sequence, with a Slack note explaining why now, who engaged, and a sample first email.",
    how:"A fit score compares industry, size and tech stack with the ideal customer profile. An intent score adds up triggers like pricing-page visits, content downloads, new hires and funding news. Routing rules assign by territory and account owner, and every decision is logged with its reason.",
    right:"It’s built on the AI agents I already use to flag when an account is heating up. Success will be measured by how many routed accounts book a meeting, how often reps use the drafted email, and the time from signal to first touch.",
    decisions:"Keep a person in the loop: the agent drafts and the rep decides and sends. Log the reason behind every routing decision, so a rep or manager can always see why an account landed where it did." },

  { id:"sports-model", no:"03", kicker:"Live · Data pipeline · Built with AI",
    title:"Finding out which sports analysts’ picks actually hit",
    meta:"Claude · Google Sheets · Show transcripts · Web search · 2026",
    syn:"Analysts make dozens of picks a day across hours of video, with no easy way to know whose picks hit or whether “high confidence” means anything. This turns the shows into a scored, graded dataset.",
    metrics:[["2","leagues tracked: NBA and NFL"],["Daily","automatic grading"],["Per analyst","hit rate tracked"],["Points","based confidence score"]],
    what:"It pulls the transcripts of daily analyst shows, logs every pick and lean with its reasoning and source, scores confidence, and grades every pick against final results each morning.",
    how:"Confidence is scored in points, with extra points when an analyst backs a pick with data or when several analysts agree. Hit rate is tracked by analyst and color-coded at a glance. NFL uses a simpler score based on matchup, injuries and game script.",
    right:"Every pick is graded against the final result automatically, so the hit rates come from the record, not memory. Next is calibration: checking whether picks rated 70% confident actually hit about 70% of the time. It’s the same test you’d run on a lead score.",
    decisions:"Log everything, including leans, and tag it, so nothing gets cherry-picked after the fact. Keep the reasoning for every pick, so a hit or a miss can be traced back to why it was made." },

  { id:"job-agent", no:"04", kicker:"Live · AI workflow",
    title:"Running my own job search like a sales pipeline",
    meta:"Claude · Google Sheets · Google Docs · Gmail · 2026",
    syn:"Tailoring a resume for every role, tracking dozens of applications and remembering who replied is a full-time job of its own. This agent handles the repeatable parts and keeps every application’s status current.",
    metrics:[["5","resume tracks"],["1","approved source of truth"],["Auto","status updates from email"],["Daily","pipeline view"]],
    what:"It tailors a resume to each posting from a library of approved facts, logs the application in a tracker, and updates the status automatically when replies arrive.",
    how:"A fact library of confirmed accomplishments feeds every resume. A Google Sheets tracker holds links, stage and days since applied, and inbox scanning moves each application forward when a recruiter replies.",
    right:"Every claim on every resume traces back to an approved fact, and anything I correct is logged so it never comes back.",
    decisions:"One source of truth: if a fact isn’t approved in the library, it doesn’t go on a resume. Track applications like deals, with stages, aging and next steps." },

  { id:"exec-podcast", no:"05", kicker:"Client project · Automation · AI audio",
    title:"Turning a CEO’s daily agenda into a morning audio briefing",
    meta:"Make.com · ElevenLabs · Outlook · OneDrive · Claude · 2026",
    syn:"A busy CEO gets a dense agenda email every day but rarely has time to read it closely before the day starts. This turns it into a short audio briefing, delivered every morning with no one producing it by hand.",
    metrics:[["Daily","delivery"],["0","manual steps"],["5","episode series planned"],["1","episode live as a pilot"]],
    what:"It reads the daily agenda email and writes a short briefing: what’s on the calendar, who’s in each meeting and what to prepare. Then it voices it and emails it to the CEO.",
    how:"Claude writes the script, ElevenLabs voices it, and a Make.com scenario saves the MP3 and an episode log to OneDrive and sends the email every morning.",
    right:"Acceptance criteria were agreed in writing before building, so success had a clear definition from day one.",
    decisions:"Demo one episode (calendar and time) before building the rest. Four more are planned: meetings to revenue, executive intelligence, company pulse and a growth radar." },

  { id:"agent-suite", no:"06", kicker:"Shipped · AI agents · Demand gen",
    title:"Taking the busywork off a lean demand gen team with six AI agents",
    meta:"Claude Skills & Projects · MCP · HubSpot · Salesforce · Clay · 2026",
    syn:"A lean demand gen team at a B2B fintech was spending most of its week on copy, campaign setup, reporting and CRM cleanup instead of strategy. Six AI workflows took on the repeatable work.",
    metrics:[["6","AI workflows shipped"],["~50%","more team output"],["SFDC","numbers cross-checked"],["SOP","written for every agent"]],
    what:"An email copy and sequencing agent, a content finder for the content library, campaign builds, performance analysis, and Salesforce data-hygiene audits.",
    how:"Each workflow runs on Claude Skills and Projects connected to the team’s tools. You pick the goal, audience and content, and the agent drafts; a person reviews before anything ships.",
    right:"The performance-analysis agent’s numbers (leads, conversion, pipeline) are cross-checked against Salesforce before anyone uses them.",
    decisions:"Every agent has a written brief and a human check, so speed never comes at the cost of accuracy." }
];

function projectHTML(p){
  var met=p.metrics.map(function(m){return '<div><b>'+m[0]+'</b><span>'+m[1]+'</span></div>';}).join('');
  var code=(p.code && hasGithub)?'<a class="btn lime sm" href="'+GITHUB_URL+'" target="_blank" rel="noopener">View the code <span class="ar">↗</span></a>':'';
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
    '<div class="pj-body" id="'+p.id+'-body"><div class="pj-clip"><div class="pj-in">'+
      '<div class="pj-sec"><h5>What it does</h5><p>'+p.what+'</p></div>'+
      '<div class="pj-sec"><h5>How it works</h5><p>'+p.how+'</p></div>'+
      '<div class="pj-sec"><h5>How I know it’s right</h5><p>'+p.right+'</p></div>'+
      '<div class="pj-sec"><h5>Decisions I made along the way</h5><p>'+p.decisions+'</p></div>'+
      (code?'<div class="pj-acts">'+code+'</div>':'')+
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

  // project list (home + projects page)
  var plist=document.getElementById('plist');
  if(plist){
    plist.innerHTML=PROJECTS.map(projectHTML).join('');
    plist.querySelectorAll('.pj').forEach(function(pj){
      var h=pj.querySelector('.pj-head');
      h.addEventListener('click',function(){ var o=pj.classList.toggle('open'); h.setAttribute('aria-expanded',o); });
    });
    if(location.hash){ var t=document.getElementById(location.hash.slice(1)); if(t&&t.classList.contains('pj')){ t.classList.add('open'); t.querySelector('.pj-head').setAttribute('aria-expanded','true'); setTimeout(function(){t.scrollIntoView({block:'start'});},60);} }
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
