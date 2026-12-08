// Automatisch aus index.html kopiert (Heatmap-Berechnung), damit die Testseite dieselben Werte nutzt.
// Erwartet die globalen Variablen SPLITS, trainingLog und heatmapActiveSplit.
var M3D_MUSCLES = {
  brust:'Brust', schultern:'Schultern', bizeps:'Bizeps', trizeps:'Trizeps',
  unterarme:'Unterarme', latissimus:'Latissimus', ruecken:'Rücken oben',
  ruecken_unten:'Rücken unten', bauch:'Bauch', quadrizeps:'Quadrizeps',
  hamstrings:'Hamstrings', gesaess:'Gesäß', waden:'Waden', abduktoren:'Abd-/Adduktoren'
};

var M3D_PLAN_MAP = {
  'Brust':'brust',
  'Schultern':'schultern',
  'Bizeps':'bizeps','Bizeps brachii':'bizeps','Brachialis':'bizeps',
  'Trizeps':'trizeps','Trizeps brachii':'trizeps','Langer Trizepskopf':'trizeps',
  'Unterarme':'unterarme',
  'Latissimus':'latissimus',
  'Rücken':'ruecken','Rücken oben':'ruecken','Trapezmuskel':'ruecken','mittlerer Rücken':'ruecken','Rhomboiden':'ruecken',
  'Rücken unten':'ruecken_unten','Rückenstrecker':'ruecken_unten','Wirbelsäule':'ruecken_unten',
  'Bauch':'bauch',
  'Quadrizeps':'quadrizeps','Quadrizeps isoliert':'quadrizeps','Oberschenkel':'quadrizeps','Beinstrecker':'quadrizeps',
  'Hamstrings':'hamstrings','Beinbeuger':'hamstrings','hintere Oberschenkel':'hamstrings','Hintere Oberschenkel':'hamstrings',
  'Gesäßmuskel':'gesaess','Gesäß':'gesaess','Gluteus maximus':'gesaess',
  'Waden':'waden','Wadenmuskulatur':'waden','Wadenbeinmuskel':'waden',
  'Abduktoren':'abduktoren','Adduktoren':'abduktoren',
  'Schulter':'schultern','vorderer Deltoideus':'schultern','seitlicher Deltoideus':'schultern','hintere Schultern':'schultern',
  'Serratus':'latissimus','Serratus anterior':'latissimus','Teres major':'latissimus',
  'hinterer Deltoideus':'schultern','hintere Deltoideus':'schultern',
  'innere Brust':'brust','untere Brust':'brust','obere Brust':'brust',
  'laterale Wadenmuskulatur':'waden','mediale Wadenmuskulatur':'waden',
  'schräge Bauchmuskeln':'bauch','seitliche Rumpfmuskeln':'bauch','Rumpfmuskeln':'bauch',
  'Stabilisation':'bauch','Kernmuskulatur':'bauch',
  'Unterarm':'unterarme','Unterarmmuskeln':'unterarme','Supination':'unterarme',
  'Bizeps, Supination':'bizeps',
  'Nacken':'ruecken','Nackenmuskulatur':'ruecken',
  'Brustbein':'brust'
};

function m3dGetPlanVolume(){
  var vol={};
  Object.keys(M3D_MUSCLES).forEach(function(k){vol[k]=0;});
  var split=SPLITS[heatmapActiveSplit]; if(!split) return vol;
  split.days.forEach(function(day){
    if((day.tags||[]).indexOf('rest')!==-1) return;
    (day.main||[]).forEach(function(ex){
      var muscles=(ex.muscle||'').split(',');
      var sets=(ex.sets||3);
      muscles.forEach(function(ms,idx){
        var name=ms.trim();
        var k=M3D_PLAN_MAP[name];
        if(!k) return;
        // Primärmuskel = volle Sets, Sekundär = 30%
        var weight = idx===0 ? 1.0 : 0.3;
        vol[k]=(vol[k]||0)+(sets*weight);
      });
    });
  });
  return vol;
}


function m3dGetWeekDoneVolume(){
  var vol={};
  Object.keys(M3D_MUSCLES).forEach(function(k){vol[k]=0;});
  // Calculate Monday & Sunday of current week
  var now=new Date();
  var dow=now.getDay(); // 0=Sunday, 1=Monday, ..., 6=Saturday
  var daysFromMon=(dow===0?6:dow-1);
  var monday=new Date(now.getFullYear(),now.getMonth(),now.getDate()-daysFromMon,0,0,0,0);
  var sunday=new Date(monday.getFullYear(),monday.getMonth(),monday.getDate()+6,23,59,59,999);
  trainingLog.forEach(function(entry){
    var d=new Date(entry.date);
    if(d<monday||d>sunday) return;
    // Get the day from the plan to know the sets per exercise
    var split=SPLITS[entry.sk];
    if(!split||!split.days||!split.days[entry.di]) return;
    var planDay=split.days[entry.di];
    (entry.exs||[]).forEach(function(loggedEx){
      // Find matching exercise in plan to get muscle and sets info
      var planEx=null;
      (planDay.main||[]).forEach(function(pe){
        if(pe.name===loggedEx.name) planEx=pe;
      });
      if(!planEx) return;
      var muscles=(planEx.muscle||'').split(',');
      var sets=(planEx.sets||3);
      muscles.forEach(function(ms,idx){
        var name=ms.trim();
        var k=M3D_PLAN_MAP[name];
        if(!k) return;
        var weight = idx===0 ? 1.0 : 0.3;
        vol[k]=(vol[k]||0)+(sets*weight);
      });
    });
  });
  return vol;
}

function m3dHeatRgb(ratio){
  if(ratio<0.15) return [255,200,200];
  if(ratio<0.40) return [230,60,60];
  if(ratio<0.70) return [180,10,10];
  return [110,0,0];
}

function m3dHeatHex(ratio){
  if(ratio<=0)   return '#1e1e1e';
  if(ratio<0.15) return '#ffaaaa';
  if(ratio<0.40) return '#f04040';
  if(ratio<0.70) return '#aa1010';
  return '#6e0000';
}
