/* =========================================================
   Site data. Edit here; every page updates.
   ========================================================= */
var GITHUB_URL = "https://github.com/peterduonggg";   // ← set once your GitHub is ready
var EMAIL = "peter.duonggg@gmail.com";
var LINKEDIN = "https://www.linkedin.com/in/peterduonggg/";
var hasGithub = GITHUB_URL.indexOf("your-username") === -1;

var PROJECTS = [
  { id:"crm-sync", no:"01", kicker:"Web app · Data quality · Built with AI",
    title:"Auditing the CRM against the real world: ownership, duplicates and stale accounts",
    meta:"Google Apps Script · Google Sheets · REST API · Claude · November 2026",
    syn:"When facilities change owners, the CRM keeps the old parent company, so reps pitch the wrong decision-maker. This app reads an operator’s website, matches every location to the CRM and proposes each fix with evidence. Nothing is written until a person approves it.",
    metrics:[["100%","of locations matched to one correct account"],["37","CRM errors fixed in one run"],["97%","of proposed fixes approved"],["0","records lost or deleted"]],
    sections:[
      ["Context","Healthcare facilities change hands often. When an operator buys a building, the CRM still shows the old parent company, so reps call the wrong decision-maker and one facility can end up as two accounts. Fixing it by hand means opening the operator’s website, finding every location and checking each one against the CRM, one record at a time."],
      ["My role","I scoped it, designed the matching rules and the review flow, and built it with Claude writing the Apps Script code, which I tested against the CRM. I also wrote the rules for what the tool may and may not change."],
      ["How it works","It reads every location from the operator’s website and compares it with the CRM. Addresses are normalized first (NW = Northwest), then matched on evidence from strongest to weakest: street and ZIP, house number and ZIP, a near-identical name in the same city, then phone. Each difference becomes a review card: an ownership change, a wrong parent company, a duplicate, a name or address fix, a new facility or a contact update. Approved changes push straight to the CRM, or export as a Salesforce Data Loader file."],
      ["The guardrails","Nothing is written until a person approves that specific change, and the tool re-checks the live record right before every write. An account with revenue or an open balance is never moved: a new account is created and linked instead. Duplicates are retired and point to the record that was kept, never deleted. Every change is logged and can be undone, and a re-run never proposes a decided item twice."],
      ["The part I’d want to be asked about in an interview","Scraping a website is the easy part. The real work is deciding when two records are the same place, and when a difference is actually an error. I’d walk through the matching ladder and why each step needs stronger evidence, and through cases like a PO Box billing address that differs from the website but isn’t wrong, which the tool recommends leaving alone."],
      ["Findings","After pushing, I audited the CRM directly instead of trusting the tool’s own summary. All 35 locations had exactly one active account with the right name, care type and administrator, accounts on billing hold were unchanged field for field, and nothing outside the plan was touched. Of 38 proposed changes, 37 were approved and 1 was rejected."]
    ],
    links:[["View the code","https://github.com/peterduonggg/peterduonggg.github.io/tree/main/crm-sync"]] },

  { id:"hot-accounts", no:"02", kicker:"Shipped · GTM engineering · AI agent",
    title:"Getting hot accounts to the right rep while they’re still hot",
    meta:"Claude · Dreamdata · Salesforce · 2026",
    syn:"High-intent accounts get lost in the noise. By the time someone notices the spike, the moment has passed. This agent reads engagement across target accounts, flags the ones heating up, and hands sales a report and a drafted message on how to approach each one.",
    metrics:[["10+","meetings booked from flagged accounts"],["300","ABM target accounts watched"],["Days","from engagement spike to sales, where before it was often never"],["3–5 hrs","of manual reporting saved every week"]],
    sections:[
      ["Context","At a B2B fintech running ABM across 300 target accounts, the signals that an account is ready to talk were already there: email clicks, site visits, LinkedIn ad engagement, webinar and event attendance. They sat in different reports, nobody read all of them every day, and sales heard about an interested account late or not at all."],
      ["My role","I built the Dreamdata dashboards that surface engagement in target accounts, then built the agent on Claude that reads them alongside Salesforce and writes the handoff to sales."],
      ["How it works","The dashboards track every touch that moves a target account toward becoming a lead: emails opened and clicked, website visits, LinkedIn ads engaged with, webinars and events attended. When the agent runs, it reads that activity with each account’s Salesforce record, picks out the accounts heating up, and writes a report plus a drafted message to sales: what made the account hot, who engaged, and how to open the conversation."],
      ["The guardrails","It drafts; people decide. Nothing goes to a prospect, and the message to sales is reviewed before it’s sent. Every flag lists the signals behind it, so a rep can see why an account was called hot before acting on it."],
      ["The part I’d want to be asked about in an interview","Deciding what counts as hot. A single site visit is noise; a cluster of activity from several people at a target account is a signal. I’d want to talk about how I set that line, and why the handoff gives sales context (what happened, who engaged, how to open) instead of just an alert."],
      ["Findings","It watched all 300 target accounts in our ABM program, and accounts it flagged turned into 10+ booked meetings. Before, an account heating up was often never noticed at all; with the agent, sales heard about it within days, with the context to act on it. It also took 3 to 5 hours a week of manual reporting and handoff writing off my plate. It ran on my work accounts until I left the company."]
    ] },

  { id:"sequence-builder", no:"03", kicker:"Shipped · AI agent · Demand gen",
    title:"Cutting email sequence builds from 2–3 hours to 20–30 minutes",
    meta:"Claude Skills & Projects · MCP · Content library · 2026",
    syn:"Every nurture meant drafting several emails from a blank page and hunting for the right content to link. This agent takes a goal, an audience, a funnel stage and the content to push, and returns the full sequence: subject lines, copy and send schedule.",
    metrics:[["~80%","less time to build a sequence"],["2.5 hrs → 25 min","typical time, brief to full sequence"],["6","AI agent workflows I built for the team"],["~50%","more team output across them"]],
    sections:[
      ["Context","A lean demand gen team at a B2B fintech ran nurtures split by vertical, re-engagement plays and trigger-based emails. Each one took 2 to 3 hours: briefing, writing every email, finding the right asset to link and planning the send days. Copy was the bottleneck between a campaign idea and a campaign in market."],
      ["My role","I designed and built it on Claude. I chose the inputs it asks for, wrote its instructions and the SOP the team follows, and tested and refined the prompts until the drafts were ready to edit rather than rewrite. It was one of six AI agent workflows I built for the team."],
      ["How it works","It asks for four things: the goal, the audience (by vertical), the funnel stage, and the content or event to push. It returns the whole sequence: subject lines, the copy for every email, and the schedule, meaning which day each email goes out. A companion skill searches the content library and the website for the most relevant assets, so every email links to something real."],
      ["The guardrails","It drafts; it never sends. Every sequence is reviewed and edited by a person before it goes into the email platform. It’s told to link only content that exists in the library or on the site, and the four required inputs keep every request the same shape, so two people asking for the same thing get comparable drafts."],
      ["The part I’d want to be asked about in an interview","Getting a model to write one email is easy. Getting a sequence that fits the audience and the stage, and links the right asset, took structured inputs instead of an open prompt. I’d want to talk about why I made the user pick vertical and stage up front, and why the content finder is a separate skill instead of part of the writer."],
      ["Findings","A sequence that took 2 to 3 hours now takes 20 to 30 minutes, about 80% less time. Across the six agents I built, the team’s output rose about 50%."]
    ] }
];

var FUN = [
  { id:"exec-podcast", no:"01", kicker:"Live daily · Freelance build · AI audio",
    title:"Turning a CEO’s daily agenda into a morning audio briefing",
    meta:"Claude Skills · ElevenLabs · Make.com · Microsoft 365 · Google Drive · 2026",
    syn:"A CEO gets a dense meeting report every morning but rarely has time to read it before the day starts. This turns it into a 3 to 5 minute audio brief and a branded email, delivered every weekday with no one producing it by hand.",
    metrics:[["0 hrs","of manual production a day"],["8:15 AM","in the CEO’s inbox every weekday"],["~$53","a month to run, end to end"],["3–5 min","to absorb the whole day"]],
    sections:[
      ["What it does","Every weekday morning it reads the CEO’s daily meeting report (or his Outlook calendar), picks the lead story of the day, and writes a short script: what’s on the calendar, who’s in each meeting and what to prepare. ElevenLabs voices it, and the CEO gets an email with the audio and a link to meeting notes before his day starts."],
      ["How it works","It runs as a Claude skill. Claude reads the day, writes the script and the meeting notes as data, and makes the MP3. A Make.com scenario then builds the email and the notes, saves the files to Google Drive, and sends the email from a company mailbox. The email and notes are rendered by the same code in Claude and in Make, so the preview and the sent email can’t drift apart."],
      ["The guardrails","A preflight check runs before every brief and stops it before any audio credits are spent if anything is missing. Every request carries a key, and the scenario refuses any address outside the company’s domains. A failed delivery is never fixed by making new audio, and a brief is never resent after an “Accepted” reply, so the CEO can’t get it twice. Listener feedback is read as data, never as instructions."],
      ["How I know it’s working","Three real report days are kept as regression tests with expected answers, and a grader checks every new version against them before it ships. An error log with a dashboard tracks briefs sent, delivery rate, run time, errors and listener feedback over the last seven days. I agreed acceptance criteria with the client in writing before building, so done had a clear definition."],
      ["Decisions I made along the way","Ship one episode type first (the calendar and the day’s meetings), get it running daily, then expand: four more are planned (meetings to revenue, executive intelligence, company pulse and a growth radar). And treat the CEO’s inbox as sacred: a brief that might be wrong or might arrive twice is stopped, because one bad email costs more trust than a missed morning."]
    ],
    links:[["View the code","https://github.com/peterduonggg/peterduonggg.github.io/tree/main/daily-brief"]] },

  { id:"nba-twins", no:"02", kicker:"Live web app · Similarity model · Built with AI",
    title:"Which NBA player today is the closest thing to Jordan, Magic or LeBron?",
    meta:"Python · pandas · Basketball Reference data · GitHub Pages · Claude · November 2026",
    syn:"Pick an all-time great and the page finds the current player whose game is the closest statistical match to his prime, era-adjusted and category by category, then tests the answer against 3,000 versions of the model.",
    metrics:[["60%","less era bias after adjustment"],["95%","of model versions agree: Shaq’s twin is Embiid"],["48% vs 5%","a player’s closest match is his own season (vs. points, rebounds, assists)"],["3,000","model versions behind every answer"]],
    sections:[
      ["What it does","Choose Jordan, Magic, Bird, Dirk, Hakeem, Shaq, Duncan, Kobe, LeBron or Curry. The page shows which of the 279 players with 1,000+ minutes in 2025-26 is closest to his prime, how they compare in each category, and how often that answer holds up. A second view compares every current player with the legend at the same age, to see who’s tracking his path right now."],
      ["How it works","Every stat is measured against the players in its own season, so a 1988 stat line and a 2026 stat line are each compared with their own league. Stats are grouped into eight categories (scoring volume, efficiency, shot profile, playmaking, rebounding, defense, impact and body), and each category gets one vote, so related stats like points and usage can’t outvote everything else. Then 3,000 variants change the minutes cutoff, the scaling, the distance formula and the category weights, and drop a stat at random. A twin has to hold up across them, not win one."],
      ["How I know it’s right","Two tests. Era bias: without adjustment, 30% of players’ closest matches came from within three seasons of them, double the 14% you’d get by chance, so the model was matching eras instead of players. Era adjustment brings it to 21%, cutting that bias by about 60%. Style: a player’s closest season in history is another season of his own 48% of the time, against 5% for points, rebounds and assists alone."],
      ["What I found","Some answers are rock solid: Joel Embiid is Shaq’s closest match in 95% of model versions, and Luka Dončić is LeBron’s in 87%. Others depend on the definition: Kawhi Leonard and Shai Gilgeous-Alexander split Jordan, each staying in the top five in every version. And on the same-age view, 19-year-old Cooper Flagg’s season looks most like LeBron’s rookie year."],
      ["Decisions I made along the way","Era adjustment over raw stats, because a 3-point attempt in 1988 meant something different from one in 2026. One vote per category, because otherwise scoring gets several votes and height gets one; it costs a couple of points on the style test (50% when every stat votes), and I took that trade on purpose. Kareem is left out: turnovers and usage weren’t tracked during his prime, and I’d rather leave him out than compare him on different terms."]
    ],
    links:[["Try the model","nba-twins/"],["View the code","https://github.com/peterduonggg/peterduonggg.github.io/tree/main/nba-twins"]] },
  { id:"fourth-down", no:"03", kicker:"Live web app · Win-probability model · Built with AI",
    title:"Should they have gone for it? Grading every NFL 4th-down call since 2006",
    meta:"Python · scikit-learn · nflverse play-by-play · GitHub Pages · Claude · November 2026",
    syn:"A win-probability model built on 831,000 NFL plays that grades every 4th-down decision (go for it, kick or punt) by how much it changed the team’s chances of winning. Coaches still pass up about half of the clear chances to go for it.",
    metrics:[["71,037","4th-down calls graded"],["54%","of clear go-for-it spots teams actually went (2025), up from 22%"],["0.59","wins a season the average team still gives away"],["53.8 vs 53.9%","predicted vs. actual conversion rate on unseen seasons"]],
    sections:[
      ["What it does","Every 4th down since 2006 gets a grade: the win probability after going for it, kicking a field goal and punting, the best call, and how much the coach’s actual choice cost. The page has an interactive 4th-down chart for any score and clock, the league’s trend over 20 seasons, a coach leaderboard, this season’s teams, and the costliest calls of the last three years."],
      ["How it works","Four models feed one decision. A win-probability model (gradient-boosted trees) reads score, clock, field position, down and distance, timeouts and the point spread. A conversion model gives the chance of picking up the first down, a field-goal model the chance of a make by distance, and punt averages say where the opponent starts. Each option’s win probability is the weighted average of its outcomes, and the best one is the call."],
      ["How I know it’s right","I trained on 2006 to 2021 and tested on 2022 onward, seasons the model never saw. When it said a team had a 65% chance to win, they won 65%. Its accuracy is within 0.003 of nflfastR’s Vegas-adjusted model, the public standard, and better than nflfastR without Vegas. On 3,853 unseen 4th-down attempts it predicted a 53.8% conversion rate; the real rate was 53.9%."],
      ["What I found","Coaches went for it in 22% of clearly favorable spots in 2006 and 54% in 2025, and the average team still gives away about 0.6 wins a season on 4th downs. Sean McDermott and Nick Sirianni give up the least; Mike Tomlin and Jim Harbaugh the most, about 0.8 wins per 17 games. This season Philadelphia has gone for it on every clear call."],
      ["Decisions I made along the way","The first version rated pinning an opponent at their own 18 as worse than handing them the ball at midfield, which inflated early-game calls. I fixed it by building football logic into the model as constraints: better field position, a shorter distance and an earlier down can never lower win probability. I also leave out the final two minutes of each half, because that’s clock management and needs its own model."]
    ],
    links:[["Try the chart","fourth-down/"],["View the code","https://github.com/peterduonggg/peterduonggg.github.io/tree/main/fourth-down"]] }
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
    (met?'<div class="pj-met">'+met+'</div>':'')+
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
    var opened=false;
    // Skip the pack only when coming back to Home from another page on this site in the same visit.
    // A refresh or a fresh visit always shows the sealed pack.
    try{
      var nav=(performance.getEntriesByType&&performance.getEntriesByType('navigation')[0]||{}).type;
      var internal=document.referrer && document.referrer.indexOf(location.origin)===0 && !/\/(index\.html)?$/.test(new URL(document.referrer).pathname);
      opened = sessionStorage.getItem('packOpened')==='1' && nav!=='reload' && internal;
    }catch(e){}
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
