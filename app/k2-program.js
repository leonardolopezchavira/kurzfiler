/*
 * KurzFiler for macOS — K2000 program parameters
 * Names, ranges and display values of the settings in a K2000 program, and functions to read,
 * change and create programs. Byte numbers count from the segment tag, so byte 1 is data[0].
 *
 * Rule: a value or byte that this file does not know is kept as it is. Values are limited only
 * when the user changes them, never when a program is read.
 *
 * No dependencies except krz-core.js; runs in the browser and in Node (for tests).
 * Licensed under the GNU General Public License v3 or later (see LICENSE).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'));
  else root.K2P = factory(root.KRZ);
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';

  // ---------------------------------------------------------------- tables
  // Values as the instrument displays them. A run is [step, count] in units of the last digit.
  const SCALES = {
    envScale: { unit: 'x', dec: 3, from: -43, start: 18, runs: [[2,2],[3,1],[2,1],[3,3],[4,1],[3,1],[4,1],[3,1],[5,1],[6,3],[7,1],[10,8],[20,3],[30,1],[20,1],[30,3],[40,1],[30,1],[40,1],[30,1],[50,1],[60,3],[70,1],[100,8],[200,3],[300,1],[200,1],[300,3],[400,1],[300,1],[400,1],[300,1],[500,1],[600,3],[700,1],[1000,8],[2000,3],[3000,1],[2000,1],[3000,3],[4000,1],[3000,1],[4000,1],[3000,1]] },
    keysPerSec: { unit: 'key/s', dec: 1, from: 0, start: 10, runs: [[2,20],[3,2],[4,1],[5,8],[10,16],[20,12],[30,2],[40,1],[50,8],[100,16],[200,12],[300,2],[400,1],[500,8],[1000,16],[2000,2]] },
    lfoRate: { unit: 'Hz', dec: 2, from: 0, start: 0, runs: [[1,20],[5,16],[10,90],[20,50],[50,10]] },
    cents100: { unit: 'ct', dec: 0, from: 0, start: 0, mirror: true, runs: [[2,12],[3,2],[5,6],[10,4],[20,1],[30,1],[50,7],[100,91],[400,3]] },
    fineHz: { unit: 'Hz', dec: 2, from: 0, start: 0, mirror: true, runs: [[10,60]] },
    ctKey2: { unit: 'ct/key', dec: 0, from: 0, start: 0, mirror: true, runs: [[2,125]] },
    dbHalf: { unit: 'dB', dec: 1, from: 0, start: 0, mirror: true, runs: [[5,60]] },
    dbKey: { unit: 'dB/key', dec: 2, from: 0, start: 0, mirror: true, runs: [[2,100]] },
    octWidth: { unit: 'oct', dec: 3, from: 0, start: 10, runs: [[0,1],[1,1],[2,1],[1,2],[0,1],[1,1],[2,1],[1,3],[3,1],[1,1],[3,1],[2,1],[1,1],[3,1],[1,1],[3,1],[2,1],[1,1],[3,1],[1,1],[3,1],[2,1],[5,10],[10,10],[20,15],[50,90]] },
    octKey: { unit: 'oct/key', dec: 3, from: 0, start: 0, mirror: true, runs: [[2,100]] },
    octVel: { unit: 'oct', dec: 2, from: 0, start: 0, mirror: true, runs: [[1,10],[2,45],[5,20],[10,30]] },
    pctKey2: { unit: '%/key', dec: 1, from: 0, start: 0, mirror: true, runs: [[2,80]] },
    pct2: { unit: '%', dec: 0, from: 0, start: 0, mirror: true, runs: [[2,100]] },
    ct100: { unit: 'ct', dec: 0, from: 0, start: 0, mirror: true, runs: [[100,108]] },
    times: { unit: 'x', dec: 3, from: 4, start: 100, runs: [[25,156]] },
    timesVel: { unit: 'x', dec: 2, from: 0, start: 0, mirror: true, runs: [[5,80]] },
    timesKey: { unit: 'x/key', dec: 3, from: 0, start: 0, mirror: true, runs: [[2,100]] },
    pctKey1: { unit: '%/key', dec: 1, from: 0, start: 0, mirror: true, runs: [[1,80]] },
    dbQuarter: { unit: 'dB', dec: 2, from: -128, start: -3200, runs: [[25,176]] },
    dbHalfVel: { unit: 'dB', dec: 1, from: 0, start: 0, mirror: true, runs: [[5,96]] },
    depthCt: { unit: 'ct', dec: 0, from: 0, start: 0, mirror: true, runs: [[1,20],[2,15],[5,10],[10,10],[20,15],[50,10],[100,20],[200,15]] },
    depthCtKey: { unit: 'ct/key', dec: 0, from: 0, start: 0, mirror: true, runs: [[1,50],[2,25],[5,20],[10,30]] },
    volts: { unit: 'v', dec: 1, from: 0, start: 0, runs: [[1,160]] },
    voltsVel: { unit: 'v', dec: 1, from: 0, start: 0, mirror: true, runs: [[2,80]] },
    voltsKey: { unit: 'v/key', dec: 2, from: 0, start: 0, mirror: true, runs: [[2,100]] },
    hzRange: { unit: 'Hz', dec: 1, from: 0, start: 1, runs: [[9,1],[90,1],[900,1],[9000,1]] },
    hzFine: { unit: 'x', dec: 2, from: 0, start: 100, runs: [[1,50],[2,75],[5,60],[10,40],[25,20],[50,10]] },
    hzKey: { unit: 'x/oct', dec: 2, from: -90, start: 10, runs: [[1,110],[10,52],[20,18]] },
    hzVel: { unit: 'x', dec: 3, from: -110, start: 10, runs: [[1,20],[2,35],[10,20],[20,45],[100,24],[200,32],[500,44]] },
    ctKey: { unit: 'ct/key', dec: 0, from: 0, start: 0, mirror: true, runs: [[5,8],[2,25],[1,20],[2,25],[5,8],[20,10],[50,16],[100,4],[200,4]] },
    ct: { unit: 'ct', dec: 0, from: 0, start: 0, mirror: true, runs: [[1,20],[2,15],[5,10],[10,10],[20,10],[50,12],[100,40],[300,1],[200,1],[500,2],[200,1],[500,1]] },
    delay: { unit: 's', dec: 3, from: 0, start: 0, runs: [[2,25],[5,10],[10,20],[20,35],[50,80],[100,50],[200,10],[500,24],[1000,1]] }
  };

  const SOURCES = [
    'OFF', 'MWheel', 'Breath', 'MIDI03', 'Foot', 'PortTim', 'Data', 'Volume', 'Balance', 'MIDI09', 'Pan', 'Express', 'MIDI12', 'MIDI13', 'MIDI14',
    'MIDI15', 'Ctl A', 'Ctl B', 'Ctl C', 'Ctl D', 'MIDI20', 'MIDI21', 'MIDI22', 'MIDI23', 'MIDI24', 'MIDI25', 'MIDI26', 'MIDI27', 'MIDI28', 'MIDI29',
    'MIDI30', 'MIDI31', 'Chan St', 'MPress', 'BMPress', 'PWheel', 'Bi-Mwl', 'AbsPwl', 'GASR2', 'GFUN2', 'GLFO2', 'GLFO2ph', 'GFUN4', 'Vol Ctl',
    'Pan Ctl', 'Bal Ctl', 'ChanCnt', 'A Clk4', '~AClk4', 'B Clk4', '-BClk4', 'A Clk2', '~AClk2', 'B Clk2', '-BClk2', 'Sync St', 'AClock', '~A Clk',
    'BClock', '-B Clk', 'GPhas1', 'GPhas2', 'GRand1', 'GRand2', 'Sustain', 'PortSw', 'SostPd', 'SoftPd', 'MIDI68', 'FrezPd', 'MIDI70', 'MIDI71',
    'MIDI72', 'MIDI73', 'MIDI74', 'LegatoSW', 'MIDI76', 'MIDI77', 'MIDI78', 'MIDI79', 'Ctl E', 'Ctl F', 'Ctl G', 'Ctl H', 'MIDI84', 'MIDI85',
    'MIDI86', 'MIDI87', 'MIDI88', 'MIDI89', 'MIDI90', 'FX Depth', 'MIDI92', 'MIDI93', 'MIDI94', 'MIDI95', 'Note St', 'Key St', 'KeyNum', 'BKeyNum',
    'AttVel', 'InvAVel', 'PPress', 'BPPress', 'RelVel', 'Bi-AVel', 'VTRIG1', 'VTRIG2', 'RandV1', 'RandV2', 'ASR1', 'ASR2', 'FUN1', 'FUN2', 'LFO1',
    'LFO1ph', 'LFO2', 'LFO2ph', 'FUN3', 'FUN4', 'AMPENV', 'ENV2', 'ENV3', 'Loop St', 'PB Rate', 'Atk State', 'Rel State', 'ON', '-ON', 'GKeyNum',
    'GAttVel', 'GLowKey', 'GHiKey'];
  const FX_PARAMS = [
    'None', 'AccentDelay', 'AccentLevel', 'Band1Freq', 'Band1Level', 'Band2Freq', 'Band2Level', 'Band3Freq', 'Band3Level', 'Bypass', 'ChorusDelay',
    'ChrEQSource', 'ChrLFODepth', 'ChrLFOSpeed', 'HiFrqDamping', 'RevDecayTime', 'DlyEQSource', 'DlyFeedback', 'DelayIn:Chr', 'DelayIn:Dry',
    'DelayIn:EQ', 'DelayIn:Fla', 'DelayTime', 'FeedbckDelay', 'Tap1Delay', 'Tap2Delay', 'Tap3Delay', 'Tap4Delay', 'DryLevel', 'EarlyDelay',
    'EarlyDiff', 'EarlyLevel', 'Envelopment', 'FlangeDelay', 'FlaEQSource', 'FlaFeedBack', 'FlaLFODepth', 'FlaLFOSpeed', 'GateDecTime',
    'GateEnvelope', 'Graphic16K', 'Graphic63Hz', 'Graphic1.0K', 'Graphic125Hz', 'Graphic2.0K', 'Graphic250Hz', 'Graphic4.0K', 'Graphic500Hz',
    'Graphic8.0K', 'LoPassFreq', 'AccentLvl L', 'AccentLvl R', 'Chorus L', 'ChorusLevel', 'Chorus R', 'Delay L', 'Delay R', 'DryLevel', 'EQ Level',
    'Flange L', 'Flange Level', 'Flange R', 'Gate R', 'Reverb L', 'Reverb R', 'Reverse L', 'Reverse R', 'Tap 1 L', 'Tap 1 R', 'Tap 2 L',
    'Tap 2 Level', 'Tap 2 R', 'Tap 3 L', 'Tap 3 Level', 'Tap 3 R', 'Tap 4 L', 'Tap 4 R', 'RevDecayTime', 'RoomVolume', 'Position', 'RevPreDelay',
    'RepeatHold', 'Reverb Decay', 'HiFrqDamping', 'Rev in:Chr', 'Rev in:Dly', 'Rev in:Dry', 'Rev in:Fl', 'ReverbLevel', 'ReverseTime', 'GrossSize',
    'LaterDelay', 'LaterLevel', 'LaterDiff', 'Gate L'];
  // built-in keymaps and effects, as lists that start at the given number
  const ROM_KEYMAPS = {
    1: [
      'Grand Piano', 'Dual Elec Piano', 'Hard Elec Piano', 'Soft Elec Piano', 'Voices', 'Ensemble Strings', 'Elec Jazz Guitar', 'Acoustic Guitar',
      '5 String Guitar', 'Dual E Bass', 'Elec Pick Bass', 'Elec Slap Bass', 'Finger Atk Bass', 'Flute', 'Tenor Saxophone', 'Sax no Altissimo',
      'Trumpet', 'Trombone', 'Trombone/Trumpet', 'Preview Kit', 'Dry Kit 1', 'Dry Kit 2', 'Dry Kit 3', 'Dry Kit 4', 'Ambient Kit 1', 'Ambient Kit 2',
      'Ambient Kit 3', 'Ambient Kit 4', 'Ambient Kit 5', 'Ambient Kit 6', 'Ambient Kit 7', 'Ambient Kit 8', 'Ambient Kit 9', 'Ambient Kit 10',
      'Ambient Kit 11', 'Ambient Kit 12', '2 8ve Dry Kit', 'General MIDI kit', 'Ride Rim Cymbal', 'Ride Bell Cymbal', 'Crash Cymbal', 'Closed Hihat',
      'SlightOpen Hihat', 'Open Hihat', 'Open>Close Hihat', 'Foot Close Hihat', '22in Dry Kick', '20in Dry Kick', '24in Amb Kick', '20in Amb Kick',
      '22in Amb Kick', '8in Dry Snare', 'Dual Metal Snare', 'Metal Snare Soft', 'Metal Snare Hard', 'Ambient Snare 1', 'Ambient Snare 2',
      'Ambient Snare 3', 'Ambient Snare 4', 'Sidestick', 'Toms in 4ths', '10in Dry Tom', '12in Dry Tom', '14in Dry Tom', '10in Amb Tom',
      '12in Amb Tom', '13in Amb Tom', '16in Amb Tom', 'Preview Perc', '5 8ve Latin Perc', 'Metal Perc', 'Tracking Perc', 'Conga Bass', 'Conga Slap',
      'Conga Tone', 'Conga Tap', 'Timbale', 'Timbale Shell', 'Cabasa', 'Claves', 'Cowbell', 'Tambourine', 'Handclap', 'Perc Loop 1', 'Perc Loop 2',
      'Perc Loop 3', 'Perc Loop 4', 'Chiff', 'Chirp', 'FM Bell Trans', 'Waterphone', 'Metal Clank', 'TimbaleShell Atk', 'Cowbell Atk', 'Timbale Atk',
      'Bell Attack', 'Clave Atk', 'Wood Bar Atk', 'Conga Tone Atk', 'Conga Slap Atk', 'Elec Pno Atk', 'Brass Attack', 'Bow Attack',
      'Jazz Guitar Atk', 'Steel Guitar Atk', 'Perc Atk 1', 'Perc Atk 2', 'Perc Atk 3', 'Wood Bars', 'Solo Strings', 'Six String Mutes', 'Oboe Wave',
      'Clav Wave', 'Elec Piano Wave', 'Bell Wave', 'Ping Wave', 'Drawbars 1-3', 'Drawbars 1-4', 'Drawbars1-3 Dist', 'Full Drawbars',
      'Drawbars 1-4,8', 'Organ Wave 1', 'Organ Wave 2', 'Organ Wave 3', 'Organ Wave 4', 'Organ Wave 5', 'Organ Wave 6', 'Organ Wave 7',
      'Partials 1-3', 'Partials 4-7', 'Partials 8-12', 'Partials 13-20', 'Partials 21-30', 'Partials 1&2', 'Partials 3&4', 'Partials 5-7',
      'Partials 8-10', 'Partials 11-15', 'Partials 16-21', 'Partials 2-4', 'Partials5,7,9,11', 'Partials 1,2,4', 'Partials 1,2,4,6', 'Partials 3-5',
      'Partials 1-3', 'Partials 1,3,5', 'Partials 1&4', 'Partials 1&6', 'Partials 1&8', 'Partials 1&12', 'Sawtooth', 'Dull Sawtooth',
      'Very Dull Saw', 'Square Wave', 'Dull Square', 'Very Dull Square', 'Buzzy Square', 'Buzz Wave', 'Hi Formant Wave', 'PrimeNumber Wave',
      'Triangle Wave', 'Third Wave', 'Sine Wave', 'ExtDynPrtls1', 'ExtDynPart2', 'ExtDynSaw', 'Mellow Vox', 'Silence', 'FluteClarn', 'Flute Breath',
      'Plus+Bass', 'Voices 2', 'Pluck2Stack', 'Amb Snare Loop', 'Preview Perc', 'Ext Dual Bass'],
    900: [
      'Oboe', 'English Horn', 'Bassoon', 'Clarinet', 'Bassoon/Oboe', 'Bsn/EHrn/Oboe', 'Flute 2', 'Eng Horn/Oboe'],
    910: [
      'Soft Trumpet', 'French Horn', 'French Hrn Sec', 'Tuba', 'Tuba/Horn', 'Tuba/Hrn Sec', 'Tuba/Sft Trmp', 'Trombet', 'Trumpbone',
      'Trombne/SftTrmpt', 'Timpani', 'Snare Roll', 'Snare Hit', 'Orch Bass Drum', 'Orch Crash', 'Tam Tam', 'Triangle', 'Tambourine Roll', 'Tamb Hit',
      'Sleigh Bells', 'Woodblock', 'Low Clave', 'Castanet Hit', 'Castanet Up', 'Dry Snares', 'Amb Snares', 'Bass Drums', 'Orch Perc Units',
      'Orch Perc Full', 'Misc Percussion', '2Hand Amb Kit', '2Hand Dry Kit', '2H Kit Unit1', '2H Kit Unit2', 'Xylophone', 'Glockenspiel', 'Chimes',
      '2Hand DrumCorp', 'Lite Metal', 'Woody Perc', 'Celeste', 'Plucked Harp', 'Harp Gliss', 'Nylon String Gtr', 'Nylon Str noA2', 'Nylon for dulc'],
    957: [
      'Acoustic Bass'],
    960: [
      'Pizz Strings', 'Full Kbd DblBass', 'Solo Violin', 'Solo Viola', 'Solo Cello', 'fast Solo Cello', 'Solo Double Bass', 'Bass/Cello',
      'Bass/Cello/Vio', 'Cello/Vla/Cello', 'Cello/Vla/Vln', 'Ens Strings 2', 'Solo Section 1', 'Solo Section 2'],
    979: [
      'BassDrum/Timp', 'Organ Wave 8', 'Buzz Wave 2', 'Ahh Buzz Wave', 'OB Wave 1', 'OB Wave 2', 'OB Wave 3', 'Tenor tune alt', 'Dual Ride 1',
      'Black Fills C', 'Orc Perc Preview', '<GM>Standard Kit', '<GM> Orch Kit', 'Castanets x 3', 'Tambourine x 3', 'Black Fills B', 'Black Fills A',
      '2HandDrumCrp NB', 'Sleigh Loop', 'BD Rumble <V2.0>', 'Church Bell']
  };
  const ROM_EFFECTS = { // by stored byte, not by number
    1: [
      'Sweet Hall', 'Warm Room', 'Rich Plate', 'Cathedral', 'Arena', 'Opera House', 'Gymnasium', 'Real Room', 'Full Bass', 'Chorus  Slap',
      'Guitar Delay 1', 'Stereo Delay', 'Crispy Lead', 'Guitar Delay 2', 'Guitar Solo 1', 'Delay Chase Room', 'Generalverb', 'DelayVerb',
      'Chor Small Hall', 'Chor Med Hall', 'Medium Chorus', 'Piano Chorus', 'Chor Verb 1', 'Chorus Delay', 'Chorus Hall 1', 'Chorus Hall 2',
      'Big Chorus Room', 'Chor+EQ+Dly', 'Rotary Organ', 'Rapid Flange', 'Comb Flange', 'Wash', 'Flange Pan', 'Flange Delay 1', 'Flange Tap',
      'Sweeping Hall', 'Swimming Delay', 'Cavernous Hall', 'Big Kick Room', 'BigSnare Chamber', 'Bright Drum Room', 'Monster Gate', 'Chor Big Hall',
      'Delay Big Hall', 'Space Flanger', 'Into The Abyss', 'Chorus Delay'],
    118: [
      'Rich Delay', 'Glass Delay', 'Real Plate', 'Real Niceverb', 'ClassicalChamber', 'Empty Stage', 'Long & Narrow', 'Far Bloom', 'Floyd Hall',
      'With A Mic']
  };
  const LFO_SHAPES = { 0: 'None', 1: 'Sine', 2: '+Sine', 3: 'Square', 4: '+Square', 5: 'Triangle', 6: '+Triangle', 7: 'Rise Saw', 8: '+Rise Saw', 9: 'Fall Saw', 10: '+Fall Saw', 20: '3 Step', 21: '+3 Step', 22: '4 Step', 23: '+4 Step', 24: '5 Step', 25: '+5 Step', 26: '6 Step', 27: '+6 Step', 28: '7 Step', 29: '+7 Step', 30: '8 Step', 31: '+8 Step', 34: '10 Step', 35: '+10 Step', 38: '12 Step', 39: '+12 Step' };
  const FUNS = { 0: 'None', 1: 'a+b', 2: 'a-b', 3: '(a+b)/2', 4: 'a/2+b', 5: 'a/4+b/2', 6: '(a+2b)/3', 9: 'a*b', 10: '-a*b', 13: 'a*10^b', 16: '|a+b|', 17: '|a-b|', 18: 'min(a,b)', 19: 'max(a,b)', 47: 'ramp(f=a+b)', 48: 'ramp(f=a-b)', 49: 'ramp(f=(a+b)/2)', 53: 'ramp(f=(a+b)/4)', 50: 'ramp(f=a*b)', 51: 'ramp(f=-a*b)', 52: 'ramp(f=a*10^b)', 54: 'a(y+b)', 57: 'y+a(y+b)', 25: 'b/(1-a)', 55: 'ay+b', 56: '(a+1)y+b', 58: 'a|y|+b', 27: 'a(b-y)', 22: 'lowpass(f=a,b)', 23: 'hipass(f=a,b)', 29: '(a+b)^2', 41: 'a AND b', 42: 'a OR b', 43: 'b > a', 61: 'Sample B On A', 62: 'Sample B On ~A', 63: 'Track B While A', 69: 'Track B While ~A', 20: 'Quantize B To A', 31: 'sin(a+b)', 32: 'cos(a+b)', 33: 'tri(a+b)', 35: 'warp1(a,b)', 36: 'warp2(a,b)', 37: 'warp3(a,b)', 38: 'warp4(a,b)', 39: 'warp8(a,b)', 64: 'diode(a-b)', 65: 'diode(a-b+.5)', 66: 'diode(a-b-.5)', 67: 'diode(a-b+.25)', 68: 'diode(a-b-.25)' };
  // time of an envelope segment in ms; the instrument shows only two decimals
  SCALES.time = { unit: 's', dec: 3, from: 0, start: 0, skip: [1, 2, 3], runs: [[2, 1], [3, 1], [5, 1], [10, 1], [20, 99], [40, 75], [100, 50], [500, 10], [1000, 10], [5000, 7]] };
  const linear = (unit, from, to) => ({ unit, dec: 0, from, start: from, runs: [[1, to - from]] });
  Object.assign(SCALES, {
    plain: linear('', -128, 127), percent: linear('%', -128, 255), semitones: linear('ST', -128, 127),
    cents: linear('ct', -128, 127), db: linear('dB', -128, 127)
  });

  // ---------------------------------------------------------------- display values
  /** {min, max, num(raw), text(raw), parse(text) -> raw or null} for one entry of SCALES */
  const scaleCache = {};
  function scale(name) {
    if (scaleCache[name]) return scaleCache[name];
    const t = SCALES[name], up = [t.start];
    for (const [step, count] of t.runs) for (let i = 0; i < count; i++) up.push(up[up.length - 1] + step);
    const values = t.mirror ? up.slice(1).reverse().map(v => -v).concat(up) : up;
    const min = t.mirror ? 1 - up.length : t.from, max = min + values.length - 1, unit10 = Math.pow(10, t.dec);
    const num = raw => raw < min || raw > max ? null : values[raw - min] / unit10;
    const s = {
      min, max, num, unit: t.unit,
      text(raw) {
        const v = num(raw);
        if (v === null) return 'value ' + raw;
        const dec = t.dec === 3 && Math.round(v * 1000) % 10 === 0 ? 2 : t.dec;
        return v.toFixed(dec) + t.unit;
      },
      parse(text, lo, hi) {
        const m = /^\s*([-+]?(?:\d+(?:[.,]\d*)?|[.,]\d+))\s*(k|ms)?/i.exec(text);
        if (!m) return null;
        let v = parseFloat(m[1].replace(',', '.'));
        const mult = (m[2] || '').toLowerCase();
        if (mult === 'ms' && t.unit === 's') v /= 1000;
        if (mult === 'k' && !/^\s*[-+\d.,]+\s*key/i.test(text)) v *= 1000;
        let best = null, dist = Infinity;
        for (let r = Math.max(min, lo === undefined ? min : lo); r <= Math.min(max, hi === undefined ? max : hi); r++) {
          if (t.skip && t.skip.includes(r)) continue;
          const d = Math.abs(num(r) - v);
          if (d < dist - 1e-9) { dist = d; best = r; }
        }
        return best;
      }
    };
    s.skip = t.skip;
    return (scaleCache[name] = s);
  }

  const CONSTANTS = (() => { // control source 133 to 251 stand for -0.99 to 0.99
    const up = [0]; for (const [s, n] of [[1, 10], [2, 40], [1, 9]]) for (let i = 0; i < n; i++) up.push(up[up.length - 1] + s);
    return up.slice(1).reverse().map(v => -v).concat(up).map(v => (v / 100).toFixed(2));
  })();
  const sourceName = v => v < 133 ? SOURCES[v] : v <= 251 ? CONSTANTS[v - 133] : 'source ' + v;
  const SOURCE_GROUPS = [
    ['On / off', [0, 127, 128]],
    ['Performance', [1, 33, 34, 35, 36, 37, 2, 4, 64, 66, 67, 65, 75, 69, 6, 7, 8, 10, 11, 5, 3, 9]],
    ['Key and velocity', [100, 101, 105, 104, 98, 99, 102, 103, 106, 107, 129, 130, 131, 132, 96, 97, 108, 109]],
    ['Envelopes', [120, 121, 122, 110, 111, 123, 125, 126, 124]],
    ['LFOs and functions', [114, 115, 116, 117, 112, 113, 118, 119]],
    ['Global', [38, 39, 40, 41, 42, 60, 61, 62, 63, 32, 46, 55, 43, 44, 45, 91]],
    ['Clocks', [56, 57, 58, 59, 47, 48, 49, 50, 51, 52, 53, 54]],
    ['Other controllers', []], ['Constants', []]
  ];
  {
    const used = new Set(SOURCE_GROUPS.flatMap(g => g[1]));
    for (let i = 0; i < 133; i++) if (!used.has(i)) SOURCE_GROUPS[7][1].push(i);
    for (let i = 133; i < 252; i++) SOURCE_GROUPS[8][1].push(i);
  }
  /** which sources a field offers: 'layer', 'fun' (adds constants) or 'global' (no per-layer sources) */
  function sourceAllowed(scope, v) {
    if (scope === 'fun') return v <= 251;
    if (v === 128 || v > 132) return false;
    // among the global modulators, ASR2, FUN2, LFO2 and FUN4 are the global ones
    return scope === 'layer' || v < 96 || v >= 127 || [111, 113, 116, 117, 119].includes(v);
  }

  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  const NOTE_RE = /^\s*([a-g])\s*([#b]?)\s*(-?\d+)\s*/i;
  function parseNote(text) {
    const m = NOTE_RE.exec(text);
    if (m) { try { return K.parseNote(m[1] + m[2] + m[3]); } catch (e) { return null; } }
    return null;
  }
  const VELOCITIES = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'];

  // ---------------------------------------------------------------- fields
  const SEG = { PGM: 8, LYR: 9, FX: 15, ASR1: 16, ASR2: 17, LFO1: 20, LFO2: 21, FUN1: 24, FUN2: 25, FUN3: 26, FUN4: 27, ENVCTL: 32, AMPENV: 33, ENV2: 34, ENV3: 35, CAL: 64, F1: 80, F2: 81, F3: 82, F4: 83 };
  /*
   * A field is {id, label, tag, byte, kind, min, max, ...}. Kinds:
   *   num (scale), list (options), flag (on = the stored value that means On), source (scope),
   *   note, freq, start (key start), keymap, effect
   * shift/bits select part of a byte, signed makes it signed, offset is added to the stored value.
   */
  const f = (id, label, tag, byte, kind, extra) => Object.assign({ id, label, tag, byte, kind, min: 0, max: 255 }, extra);
  const num = (id, label, tag, byte, sc, min, max, extra) => f(id, label, tag, byte, 'num', Object.assign({ scale: sc, signed: min < 0, min, max }, extra));
  const list = (id, label, tag, byte, options, extra) => f(id, label, tag, byte, 'list', Object.assign({ options, min: 0, max: options.length - 1 }, extra));
  const flag = (id, label, tag, byte, bit, on, extra) => f(id, label, tag, byte, 'flag', Object.assign({ shift: bit, bits: 1, on, max: 1 }, extra));
  const src = (id, label, tag, byte, scope) => f(id, label, tag, byte, 'source', { scope: scope || 'layer', max: 251 });

  const PROGRAM_FIELDS = {
    common: [
      num('bendRange', 'Pitch bend range', SEG.PGM, 4, 'ct', -123, 123),
      flag('mono', 'Monophonic', SEG.PGM, 3, 0, 1),
      flag('legato', 'Legato play', SEG.PGM, 3, 4, 0),
      flag('porta', 'Portamento', SEG.PGM, 3, 1, 1),
      num('portaRate', 'Portamento rate', SEG.PGM, 5, 'keysPerSec', 0, 127),
      flag('attackPorta', 'Attack portamento', SEG.PGM, 3, 3, 0),
      flag('globals', 'Globals', SEG.PGM, 3, 2, 1, { hint: 'ASR2, LFO2, FUN2 and FUN4 are then shared by all layers.' })
    ],
    effect: [
      f('effect', 'Effect', SEG.FX, 2, 'effect', { min: 1, max: 127 }),
      num('wetDry', 'Wet/dry mix', SEG.FX, 3, 'percent', 0, 100),
      src('wetSrc', 'Mix source', SEG.PGM, 6, 'global'), num('wetDepth', 'Mix depth', SEG.PGM, 7, 'percent', -100, 100)
    ],
    effectMods: [1, 2].map(n => {
      const b = n * 4 + 4;
      return [
        list('fxParam' + n, 'Parameter ' + 'AB'[n - 1], SEG.PGM, b + 3, FX_PARAMS),
        num('fxAdjust' + n, 'Adjust', SEG.PGM, b, 'plain', -128, 127),
        src('fxSrc' + n, 'Source', SEG.PGM, b + 1, 'global'),
        num('fxDepth' + n, 'Depth', SEG.PGM, b + 2, 'plain', -128, 127)
      ];
    })
  };

  const LAYER_FIELDS = {
    range: [
      f('loKey', 'Low key', SEG.LYR, 4, 'note', { max: 127 }), f('hiKey', 'High key', SEG.LYR, 5, 'note', { max: 127 }),
      list('loVel', 'Low velocity', SEG.LYR, 6, VELOCITIES, { shift: 3, bits: 3 }),
      list('hiVel', 'High velocity', SEG.LYR, 6, VELOCITIES.slice().reverse(), { shift: 0, bits: 3, reverse: true })
    ],
    playing: [
      list('bendMode', 'Pitch bend mode', SEG.LYR, 9, ['All', 'Off', 'Key'], { shift: 0, bits: 2 }),
      list('trigger', 'Trigger', SEG.LYR, 9, ['Normal', 'Reverse'], { shift: 7, bits: 1 }),
      src('delaySrc', 'Delay control', SEG.LYR, 12), num('minDelay', 'Minimum delay', SEG.LYR, 13, 'delay', 0, 255), num('maxDelay', 'Maximum delay', SEG.LYR, 14, 'delay', 0, 255),
      flag('opaque', 'Opaque', SEG.LYR, 9, 3, 1, { hint: 'Hides layers with a higher number in the same key and velocity range.' })
    ],
    enable: [
      src('enable', 'Enable', SEG.LYR, 7, 'global'),
      list('enableSense', 'Sense', SEG.LYR, 9, ['Reverse', 'Normal'], { shift: 2, bits: 1 }),
      num('enableMin', 'Minimum', SEG.LYR, 1, 'plain', -128, 127, { offset: 64 }), num('enableMax', 'Maximum', SEG.LYR, 11, 'plain', -128, 127, { offset: 127 })
    ],
    pedals: [
      flag('susPedal', 'Sustain pedal', SEG.LYR, 8, 1, 0), flag('sosPedal', 'Sostenuto pedal', SEG.LYR, 8, 2, 0), flag('frzPedal', 'Freeze pedal', SEG.LYR, 8, 3, 0),
      flag('ignRelease', 'Ignore release', SEG.LYR, 8, 0, 1), flag('throughAttack', 'Hold through attack', SEG.LYR, 8, 4, 1), flag('untilDecay', 'Hold until decay', SEG.LYR, 8, 5, 1)
    ],
    vtrig: [1, 2].map(n => [
      list('vtrig' + n, 'VTRIG' + n + ' level', SEG.LYR, 10, VELOCITIES, { shift: n * 4 - 4, bits: 3 }),
      list('vtrigSense' + n, 'Sense', SEG.LYR, 10, ['Normal', 'Reverse'], { shift: n * 4 - 1, bits: 1 })
    ]).flat(),
    keymap: [
      f('keymap', 'Keymap', SEG.CAL, 12, 'keymap', { word: true, max: 999 }),
      flag('stereo', 'Stereo', SEG.LYR, 9, 5, 1),
      f('keymap2', 'Second keymap', SEG.CAL, 8, 'keymap', { word: true, max: 999, when: 'stereo' }),
      num('transpose', 'Transpose', SEG.CAL, 2, 'semitones', -120, 60, { shiftWith: 1 }),
      num('kmKeyTrack', 'Key tracking', SEG.CAL, 4, 'ctKey', -120, 120), num('kmVelTrack', 'Velocity tracking', SEG.CAL, 5, 'ct', -123, 123),
      num('timbre', 'Timbre shift', SEG.CAL, 16, 'semitones', -60, 60),
      list('playback', 'Playback mode', SEG.CAL, 29, ['Normal', 'Reverse', 'Bidirectional', 'Noise'], { shift: 1, bits: 2 }),
      src('altSwitch', 'Alternative start', SEG.CAL, 15)
    ],
    pitch: [
      num('coarse', 'Coarse', SEG.CAL, 18, 'semitones', -120, 60, { shiftWith: -1 }), num('fine', 'Fine', SEG.CAL, 19, 'cents', -100, 100), num('fineHz', 'Fine Hz', SEG.CAL, 31, 'fineHz', -60, 60),
      num('keyTrack', 'Key tracking', SEG.CAL, 20, 'ctKey', -120, 120), num('velTrack', 'Velocity tracking', SEG.CAL, 21, 'ct', -123, 123),
      src('src1', 'Source 1', SEG.CAL, 22), num('depth', 'Depth', SEG.CAL, 23, 'ct', -123, 123),
      src('src2', 'Source 2', SEG.CAL, 27), src('depthCtl', 'Depth control', SEG.CAL, 24),
      num('minDepth', 'Minimum depth', SEG.CAL, 25, 'ct', -123, 123), num('maxDepth', 'Maximum depth', SEG.CAL, 26, 'ct', -123, 123)
    ],
    crossfade: [src('xfade', 'Crossfade', SEG.LYR, 15), list('xfadeSense', 'Sense', SEG.LYR, 9, ['Normal', 'Reverse'], { shift: 4, bits: 1 })]
  };
  const ALGORITHM = f('algorithm', 'Algorithm', SEG.CAL, 30, 'num', { scale: 'plain', min: 1, max: 31 });
  const ENV_MODE = list('ampMode', 'Mode', SEG.ENVCTL, 2, ['User', 'Natural'], { shift: 0, bits: 1 });
  const ENVCTL_FIELDS = [['Attack', 3], ['Decay', 8], ['Release', 12]].map(([name, b]) => {
    // the Att group has Adjust first; Dec and Rel use the same order
    const id = name.toLowerCase();
    return { name, fields: [
      num(id + 'Adjust', 'Adjust', SEG.ENVCTL, b, 'envScale', -43, 43), num(id + 'Key', 'Key tracking', SEG.ENVCTL, b + 1, 'envScale', -43, 43),
      ...(name === 'Attack' ? [num(id + 'Vel', 'Velocity tracking', SEG.ENVCTL, 5, 'envScale', -43, 43)] : []),
      src(id + 'Src', 'Source', SEG.ENVCTL, b + (name === 'Attack' ? 3 : 2)), num(id + 'Depth', 'Depth', SEG.ENVCTL, b + (name === 'Attack' ? 4 : 3), 'envScale', -43, 43)
    ] };
  });
  const ENV_NAMES = ['Att1', 'Att2', 'Att3', 'Dec1', 'Rel1', 'Rel2', 'Rel3'];
  function envelopeFields(tag) {
    const amp = tag === SEG.AMPENV;
    return {
      points: ENV_NAMES.map((n, i) => ({
        name: n,
        level: amp && i === 6 ? null : num('level' + i, n + ' level', tag, 2 + 2 * i, 'percent', amp ? 0 : -100, amp && i > 3 ? 150 : 100),
        time: num('time' + i, n + ' time', tag, 3 + 2 * i, 'time', 0, 255)
      })),
      loop: list('loop', 'Loop', tag, 1, ['Off', 'Seg 1 forward', 'Seg 2 forward', 'Seg 3 forward', null, 'Seg 1 both ways', 'Seg 2 both ways', 'Seg 3 both ways'], { shift: 0, bits: 3 }),
      count: list('loopCount', 'Repeats', tag, 1, ['Infinite'].concat(Array.from({ length: 31 }, (_, i) => String(i + 1))), { shift: 3, bits: 5 })
    };
  }
  const named = map => { const a = []; for (const k in map) a[+k] = map[k]; return Array.from(a, v => v === undefined ? null : v); };
  const FUN_LIST = named(FUNS), SHAPE_LIST = named(LFO_SHAPES);
  const asrFields = (tag, scope) => [
    src('trigger', 'Trigger', tag, 2, scope), list('mode', 'Mode', tag, 3, ['Normal', 'Hold', 'Repeat'], { shift: 0, bits: 2 }),
    num('delay', 'Delay', tag, 4, 'time', 0, 249), num('attack', 'Attack', tag, 5, 'time', 0, 249), num('release', 'Release', tag, 7, 'time', 0, 249)];
  const lfoFields = (tag, scope) => [
    list('shape', 'Shape', tag, 6, SHAPE_LIST), num('minRate', 'Minimum rate', tag, 3, 'lfoRate', 0, 184), num('maxRate', 'Maximum rate', tag, 4, 'lfoRate', 0, 184),
    src('rateCtl', 'Rate control', tag, 2, scope), list('phase', 'Phase', tag, 5, ['0°', '90°', '180°', '270°'])];
  const funFields = (tag, scope) => [
    list('fun', 'Function', tag, 1, FUN_LIST), src('a', 'Input a', tag, 2, 'fun'), src('b', 'Input b', tag, 3, 'fun')];
  /** the modulators of a layer; the ones marked shared are global if the program has Globals on */
  function modulators(global) {
    const scope = global ? 'global' : 'layer', g = global ? 'G' : '';
    const all = [['ASR1', 16], ['ASR2', 17], ['LFO1', 20], ['LFO2', 21], ['FUN1', 24], ['FUN2', 25], ['FUN3', 26], ['FUN4', 27]].map(([name, tag]) => ({
      name: g + name, tag, shared: [17, 21, 25, 27].includes(tag),
      fields: tag < 20 ? asrFields(tag, scope) : tag < 24 ? lfoFields(tag, scope) : funFields(tag, scope)
    }));
    return global ? all.filter(m => m.shared) : all;
  }

  // ---------------------------------------------------------------- DSP functions
  /*
   * Settings pages of the DSP inputs: [first field, key tracking, velocity and depth, extras].
   * number after the title: page number in the operating system.
   */
  const LEVEL = { adjust: ['db', -96, 48], key: ['dbKeyVar', 100], vel: ['db', 96] };
  const PAGES = {
    AMP: LEVEL,
    FRQ: { freq: [-48, 79], fine: ['cents', -100, 100], key: ['ctKey2', 125], vel: ['cents100', 127] },
    AMT: { adjust: ['times', 4, 160], key: ['timesKey', 100], vel: ['timesVel', 80], start: true, initial: 40 },
    DRV: Object.assign({ start: true }, LEVEL), EVN: Object.assign({ start: true }, LEVEL), ODD: Object.assign({ start: true }, LEVEL), DEP: Object.assign({ start: true }, LEVEL),
    WRP: { adjust: ['dbQuarter', -128, 48], key: ['dbKeyVar', 100], vel: ['dbHalfVel', 96], start: true },
    PWM: { adjust: ['percent', 0, 100], key: ['pctKey1', 80], vel: ['percent', 100], initial: 50 },
    RES: { adjust: ['dbHalf', -24, 48], key: ['dbKey', 100], vel: ['dbHalf', 60] },
    WID: { adjust: ['octWidth', 0, 150], key: ['octKey', 100], vel: ['octVel', 105], initial: 70 },
    PCH: { coarse: ['semitones', -120, 60], fine: ['cents', -100, 100], key: ['ctKey', 120], vel: ['ct', 123], fineHz: true, initialKey: 43 },
    LF: { coarse: ['hzRange', 0, 4], fine: ['hzFine', 0, 255], key: ['hzKey', 90], vel: ['hzVel', 110], initial: 1 },
    POS: { adjust: ['percent', -100, 100], key: ['pctKey2', 80], vel: ['pct2', 100] },
    XFD: { adjust: ['percent', -100, 100], key: ['pctKey2', 80], vel: ['pct2', 100] },
    SEP: { coarse: ['ct100', -108, 108], fine: ['cents', -100, 100], key: ['ctKey2', 125], vel: ['cents100', 127] }
  };
  SCALES.dbKeyVar = SCALES.dbKey;
  const PAGE_NAMES = { AMP: 'Level', FRQ: 'Frequency', AMT: 'Amount', DRV: 'Drive', EVN: 'Even harmonics', ODD: 'Odd harmonics', DEP: 'Depth', WRP: 'Wrap', PWM: 'Pulse width', RES: 'Resonance', WID: 'Width', PCH: 'Pitch', LF: 'LF pitch', POS: 'Position', XFD: 'Crossfade', SEP: 'Separation' };
  // code: [name, page of the first block, page of the second block, ...]
  const FUNCTIONS = {
    1: ['AMP', 'AMP'], 2: ['2POLE LOWPASS', 'FRQ', 'RES'], 3: ['BANDPASS FILT', 'FRQ', 'WID'], 4: ['NOTCH FILTER', 'FRQ', 'WID'], 5: ['2POLE ALLPASS', 'FRQ', 'WID'],
    8: ['PARA BASS', 'FRQ', 'AMP'], 9: ['PARA TREBLE', 'FRQ', 'AMP'], 10: ['PARA BASS', 'FRQ', 'AMP'], 11: ['PARA TREBLE', 'FRQ', 'AMP'], 51: ['PARA MID', 'FRQ', 'AMP'],
    12: ['HIFREQ STIMULATOR', 'FRQ', 'DRV', 'AMP'], 13: ['PARAMETRIC EQ', 'FRQ', 'WID', 'AMP'], 14: ['STEEP RESONANT BASS', 'FRQ', 'RES', 'AMP'],
    50: ['4POLE LOPASS W/SEP', 'FRQ', 'RES', 'SEP'], 54: ['4POLE HIPASS W/SEP', 'FRQ', 'RES', 'SEP'], 55: ['TWIN PEAKS BANDPASS', 'FRQ', 'WID', 'SEP'], 56: ['DOUBLE NOTCH W/SEP', 'FRQ', 'WID', 'SEP'],
    15: ['LOPASS', 'FRQ'], 16: ['HIPASS', 'FRQ'], 17: ['ALPASS', 'FRQ'], 18: ['GAIN', 'AMP'], 19: ['SHAPER', 'AMT'], 20: ['DIST', 'DRV'], 22: ['PWM', 'PWM'],
    23: ['SINE', 'PCH'], 24: ['LF SIN', 'LF'], 25: ['SW+SHP', 'PCH'], 26: ['SAW+', 'PCH'], 27: ['SAW', 'PCH'], 28: ['LF SAW', 'LF'], 29: ['SQUARE', 'PCH'], 30: ['LF SQR', 'LF'], 31: ['WRAP', 'WRP'],
    33: ['SYNC M', 'PCH'], 34: ['SYNC S', 'PCH'], 35: ['BAND2', 'FRQ', 'AMP'], 36: ['NOTCH2', 'FRQ', 'AMP'], 37: ['LOPAS2', 'FRQ', 'AMP'], 52: ['HIPAS2', 'FRQ', 'AMP'], 57: ['LPGATE', 'FRQ', 'AMP'],
    73: ['LP2RES', 'FRQ', 'AMP'], 74: ['SHAPE2', 'AMT', 'AMP'], 38: ['AMP U AMP L', 'AMP', 'AMP'], 39: ['BAL AMP', 'POS', 'AMP'], 40: ['PANNER', 'POS', 'AMP'],
    41: ['x GAIN', 'AMP'], 42: ['+ GAIN', 'AMP'], 43: ['XFADE', 'XFD'], 44: ['AMPMOD', 'AMP'], 48: ['x AMP', 'AMP'], 49: ['+ AMP', 'AMP'], 75: ['! AMP', 'AMP'], 76: ['NOISE+', 'AMP'],
    53: ['SW+DST', 'PCH'], 60: ['NONE'], 61: ['NONE'], 62: ['NONE'], 63: ['NONE'], 64: ['2PARAM SHAPER', 'EVN', 'ODD'],
    66: ['x SHAPEMOD OSC', 'PCH', 'DEP'], 67: ['+ SHAPEMOD OSC', 'PCH', 'DEP'], 68: ['SHAPE MOD OSC', 'PCH', 'DEP'], 72: ['AMP MOD OSC', 'PCH', 'DEP'],
    69: ['LOPAS2', 'FRQ'], 70: ['LPCLIP', 'FRQ'], 71: ['SINE+', 'PCH']
  };
  const ALGORITHMS = (() => {
    const W1 = [62, 13, 12, 14, 50, 54, 55, 56], W2s = [61, 2, 3, 4, 5, 64], W2 = [61, 2, 3, 4, 5, 8, 51, 9, 64];
    const wave = [23, 24, 25, 26, 27, 28, 29, 30], shape = [60, 15, 16, 17, 18, 19, 20];
    const P = shape.concat(22, wave, 31), R = shape.concat(wave, 31), Q = shape.concat(25, 26, 31);
    const C = [60, 15, 70, 16, 17, 18, 19, 20, 25, 26, 53, 71, 76], C2 = C.concat(23, 24), S = [60, 37, 73, 52, 35, 36, 57, 74];
    const G = [60, 41, 42, 43, 44], X = [48, 49, 75], U = [38, 39], pan = [40], amp = [1];
    // block number: functions that can start there
    return {
      1: { 1: W1, 4: amp }, 2: { 1: W2, 3: pan, 4: amp }, 3: { 1: W2s, 3: U }, 4: { 1: W2, 3: C, 4: amp }, 5: { 1: W2, 3: S, 4: amp }, 6: { 1: W2s, 3: C, 4: X }, 7: { 1: W2s, 3: C2, 4: X },
      8: { 1: P, 2: Q, 3: C, 4: amp }, 9: { 1: P, 2: Q, 3: S, 4: amp }, 10: { 1: P, 2: R, 3: C, 4: X }, 11: { 1: P, 2: R, 3: C2, 4: X }, 12: { 1: P, 2: P, 3: C, 4: X },
      13: { 1: P, 2: Q, 3: pan, 4: amp }, 14: { 1: R, 2: R, 3: U }, 15: { 1: P, 2: R, 3: U }, 16: { 1: R, 2: [61, 10, 11], 4: amp }, 17: { 1: P, 2: [61, 68, 72], 4: amp }, 18: { 1: R, 2: [61, 66, 67], 4: amp },
      19: { 1: [60, 69], 2: [61, 68], 4: amp }, 20: { 1: R, 2: G, 3: C, 4: amp }, 21: { 1: R, 2: G, 3: S, 4: amp }, 22: { 1: R, 2: G, 3: C2, 4: X }, 23: { 1: R, 2: G, 3: C2, 4: X },
      24: { 1: R, 2: G, 3: pan, 4: amp }, 25: { 1: R, 2: G, 3: U }, 26: { 1: [33], 2: [34], 3: pan, 4: amp }, 27: { 1: [33], 2: [34], 3: C2, 4: amp }, 28: { 1: [33], 2: [34], 3: S, 4: amp },
      29: { 1: [33], 2: [34], 3: C2, 4: X }, 30: { 1: [33], 2: [34], 3: C2, 4: X }, 31: { 1: [33], 2: [34], 3: U }
    };
  })();
  /** algorithms where F3 and F4 have their own output (upper and lower wire) */
  const DOUBLE_OUTPUT = new Set([2, 3, 13, 14, 15, 24, 25, 26, 31]);
  /** algorithms that make their own tone and do not play the keymap */
  const usesKeymap = alg => alg < 26 || alg > 31;
  const functionName = code => FUNCTIONS[code] ? FUNCTIONS[code][0] : code === 0 ? 'NONE' : 'function ' + code;

  /** fields of the input in one block (1 to 4) */
  function inputFields(block, page) {
    const p = PAGES[page], tag = 79 + block, out = [];
    if (!p) return out;
    if (p.freq) out.push(f('coarse', 'Coarse', tag, 2, 'freq', { signed: true, min: p.freq[0], max: p.freq[1] }));
    const first = p.adjust || p.coarse;
    if (first) out.push(num(p.adjust ? 'adjust' : 'coarse', p.adjust ? 'Adjust' : 'Coarse', tag, 2, first[0], first[1], first[2]));
    if (p.fine) out.push(num('fine', 'Fine', tag, 3, p.fine[0], p.fine[1], p.fine[2]));
    if (p.fineHz) out.push(num('fineHz', 'Fine Hz', tag, 15, 'fineHz', -60, 60));
    const v = p.vel;
    out.push(num('keyTrack', 'Key tracking', tag, 4, p.key[0], -p.key[1], p.key[1]));
    if (p.start) out.push(f('keyStart', 'Key start', tag, 15, 'start', { signed: true, min: -120, max: 120 }));
    out.push(num('velTrack', 'Velocity tracking', tag, 5, v[0], -v[1], v[1]),
      src('src1', 'Source 1', tag, 6), num('depth', 'Depth', tag, 7, v[0], -v[1], v[1]),
      src('src2', 'Source 2', tag, 11), src('depthCtl', 'Depth control', tag, 8), num('minDepth', 'Minimum depth', tag, 9, v[0], -v[1], v[1]), num('maxDepth', 'Maximum depth', tag, 10, v[0], -v[1], v[1]),
      list('pad', 'Pad', tag, 12, ['0dB', '6dB', '12dB', '18dB'], { shift: 0, bits: 2 }));
    return out;
  }
  const PAN = v => v === 0 ? 'Centre' : v === -8 ? 'value -8' : (v < 0 ? 'Left ' : 'Right ') + Math.abs(v);
  function outputFields(block) {
    const tag = 79 + block;
    const pan = (id, label, byte, extra) => f(id, label, tag, byte, 'pan', Object.assign({ shift: 4, bits: 4, signed: true, min: -7, max: 7 }, extra));
    return [
      list('pair', 'Output pair', tag, 14, ['A (FX)', 'B (dry)', 'C (dry)', 'D (dry)'], { shift: 3, bits: 2 }), pan('pan', 'Pan', 15), pan('pan2', 'Pan of second keymap', 3, { when: 'stereo' }),
      list('panMode', 'Pan mode', tag, 15, ['Fixed', '+MIDI', 'Auto', 'Reverse'], { shift: 2, bits: 2 }),
      list('gain', 'Gain', tag, 14, [30, 24, 18, 12, 6, 0, -6, -12].map(v => v + 'dB'), { shift: 0, bits: 3, reverse: true })];
  }

  // ---------------------------------------------------------------- values of a field
  const mask = fd => (1 << (fd.bits || 8)) - 1;
  function readRaw(data, fd) {
    if (fd.word) return (data[fd.byte - 1] << 8) | data[fd.byte];
    let v = (data[fd.byte - 1] >> (fd.shift || 0)) & mask(fd);
    if (fd.offset) v = (v + fd.offset) & 255;
    const half = 1 << ((fd.bits || 8) - 1);
    return fd.signed && v >= half ? v - 2 * half : v;
  }
  function writeRaw(data, fd, v) {
    if (fd.word) { data[fd.byte - 1] = (v >> 8) & 255; data[fd.byte] = v & 255; return; }
    if (fd.offset) v -= fd.offset;
    const m = mask(fd), s = fd.shift || 0;
    data[fd.byte - 1] = (data[fd.byte - 1] & ~(m << s) & 255) | ((v & m) << s);
  }
  function text(fd, v) {
    switch (fd.kind) {
      case 'num': return scale(fd.scale).text(v);
      case 'list': return fd.options[v] || 'value ' + v;
      case 'flag': return v === fd.on ? 'On' : 'Off';
      case 'source': return sourceName(v);
      case 'note': return v < 128 ? K.noteName(v) : 'value ' + v;
      case 'freq': return K.noteName(v + 60) + ' ' + Math.round(hz(v + 60)) + 'Hz';
      case 'start': return v < 0 ? K.noteName(v + 120) + ' both ways' : K.noteName(v) + ' upward';
      case 'pan': return PAN(v);
      case 'effect': return String(effectID(v));
    }
    return String(v);
  }
  /** turn typed text into a value of the field, or null if it is not understood */
  function parse(fd, str) {
    const clamp = v => v === null || !Number.isFinite(v) ? null : Math.max(fd.min, Math.min(fd.max, Math.round(v)));
    const plain = /^\s*[-+]?\d+\s*$/.test(str) ? parseInt(str, 10) : null;
    switch (fd.kind) {
      case 'num': return scale(fd.scale).parse(str, fd.min, fd.max);
      case 'note': { const n = parseNote(str); return clamp(n === null ? plain : n); }
      case 'freq': {
        const n = parseNote(str); if (n !== null) return clamp(n - 60);
        const m = /^\s*(\d+(?:[.,]\d*)?)\s*(k?)/i.exec(str); if (!m) return null;
        const h = parseFloat(m[1].replace(',', '.')) * (m[2] ? 1000 : 1);
        return h > 0 ? clamp(69 + 12 * Math.log2(h / 440) - 60) : null;
      }
      case 'start': { const n = parseNote(str); return n === null ? null : clamp(/b|±/i.test(str.replace(NOTE_RE, '')) ? n - 120 : n); }
      case 'pan': {
        const m = /^\s*(l|r)?[a-z]*\s*([-+]?\d*)/i.exec(str); if (/^\s*c/i.test(str)) return 0;
        if (!m || m[2] === '') return null;
        return clamp((/l/i.test(m[1] || '') ? -1 : 1) * parseInt(m[2], 10));
      }
      case 'effect': { if (plain === null) return null; for (let b = 1; b < 128; b++) if (effectID(b) === plain) return b; return null; }
      default: return plain === null ? null : clamp(plain);
    }
  }
  const effectHash = b => (K.T_EFFECT << 8) + b;
  const effectID = b => K.hashID(effectHash(b));
  const romName = (table, n) => { for (const start in table) { const s = table[start][n - start]; if (n >= +start && s) return s; } return null; };
  const romKeymapName = id => romName(ROM_KEYMAPS, id);
  const romEffectName = b => romName(ROM_EFFECTS, b);
  const romList = table => Object.entries(table).flatMap(([s, names]) => names.map((n, i) => [+s + i, n]));

  // ---------------------------------------------------------------- segments and programs
  const SEG_LEN = tag => tag === 8 || tag === 9 ? 15 : tag < 24 ? 7 : tag < 28 ? 3 : tag === 64 ? 31 : 15;
  const LAYER_ORDER = [9, 16, 17, 24, 25, 20, 21, 26, 27, 32, 33, 34, 35, 64, 80, 81, 82, 83];
  const GLOBAL_ORDER = [8, 17, 25, 21, 27, 15];
  const bytes = (len, at) => { const d = new Uint8Array(len); for (const b in at) d[b - 1] = at[b]; return d; };
  /** contents of the segments of a new program, as in the instrument's own Default Program */
  function defaultData(tag) {
    switch (tag) {
      case SEG.PGM: return bytes(15, { 1: 2, 2: 1, 4: 0x37, 5: 0x40 });
      case SEG.FX: return bytes(7, { 2: 1 });
      case SEG.LYR: return bytes(15, { 4: 12, 5: 108, 7: 127, 9: 4 });
      case SEG.ASR1: return bytes(7, { 2: 0x7f, 3: 1, 4: 0x35, 5: 0x35, 7: 0x35 });
      case SEG.ASR2: return bytes(7, { 2: 0x7f, 3: 2, 4: 0x35, 5: 0x35, 7: 0x35 });
      case SEG.LFO1: case SEG.LFO2: return bytes(7, { 3: 0x2e, 6: 1 });
      case SEG.ENVCTL: return bytes(15, { 2: 1 });
      case SEG.AMPENV: return bytes(15, { 2: 100, 8: 100 });
      case SEG.CAL: return bytes(31, { 1: 127, 4: 43, 13: 1, 24: 1, 30: 1 });
      case SEG.F1: return bytes(15, { 1: 62, 8: 1 });
      case SEG.F2: return bytes(15, { 8: 1 });
      case SEG.F3: return bytes(15, { 1: 40, 8: 1 });
      case SEG.F4: return bytes(15, { 1: 1, 2: 6, 5: 20, 8: 1, 14: 4, 15: 4 });
    }
    return new Uint8Array(SEG_LEN(tag));
  }
  const PROGRAM = -1; // "layer" number of the settings that belong to the whole program

  /** null, or the reason why the program cannot be edited here */
  function whyNotEditable(prog) {
    if (prog.problem) return 'It has data that is not known (' + prog.problem + ').';
    if (prog.mode() > 2) return 'It was made for the K2500 or K2600. This editor changes only K2000 programs.';
    const known = new Set(LAYER_ORDER.concat(GLOBAL_ORDER));
    if (prog.segs.some(s => !known.has(s.tag))) return 'It has parts that are not in K2000 programs.';
    if (!prog.segs.length || prog.segs[0].tag !== SEG.PGM) return 'The program data does not start as expected.';
    const m = split(prog);
    for (const l of [m.head, ...m.layers]) if (new Set(l.map(s => s.tag)).size !== l.length) return 'A part of the program is there twice.';
    if (m.head.some(s => !GLOBAL_ORDER.includes(s.tag)) || m.layers.some(l => l.some(s => !LAYER_ORDER.includes(s.tag)))) return 'The parts of the program are in an unexpected order.';
    if (m.layers.length !== prog.numLayers()) return 'The number of layers does not match the program data.';
    return null;
  }
  function split(prog) {
    const head = [], layers = [];
    for (const s of prog.segs) {
      if (s.tag === SEG.LYR) layers.push([]);
      (layers.length ? layers[layers.length - 1] : head).push(s);
    }
    return { head, layers };
  }
  const part = (m, layer) => layer === PROGRAM ? m.head : m.layers[layer];
  /** data of a segment; the instrument treats one that is not there as all zero */
  function segData(prog, layer, tag) {
    const p = part(split(prog), layer), s = p && p.find(x => x.tag === tag);
    return s ? s.data : new Uint8Array(SEG_LEN(tag));
  }
  const hasSeg = (prog, layer, tag) => { const p = part(split(prog), layer); return !!p && p.some(s => s.tag === tag); };

  function value(data, fd) {
    const v = readRaw(data, fd);
    // Transpose and Coarse are stored without Timbre shift, which moves them in opposite directions
    return fd.shiftWith ? v + fd.shiftWith * readRaw(data, TIMBRE) : v;
  }
  const TIMBRE = LAYER_FIELDS.keymap.find(x => x.id === 'timbre');
  const SHIFTED = [LAYER_FIELDS.keymap.find(x => x.shiftWith), LAYER_FIELDS.pitch.find(x => x.shiftWith)];
  const get = (prog, layer, fd) => value(segData(prog, layer, fd.tag), fd);

  /** [min, max] that can be stored now; Transpose and Coarse depend on Timbre shift */
  function limits(prog, layer, fd) {
    if (!fd.shiftWith) return [fd.min, fd.max];
    const t = fd.shiftWith * get(prog, layer, TIMBRE);
    return [Math.max(fd.min, t - 128), Math.min(fd.max, t + 127)];
  }

  /** change a copy: fn receives {head, layers} with segments that it can modify */
  function edit(prog, fn) {
    const why = whyNotEditable(prog); if (why) throw new Error(why);
    const m = split(prog), copy = l => l.map(s => ({ tag: s.tag, data: s.data.slice() }));
    const next = { head: copy(m.head), layers: m.layers.map(copy) };
    fn(next);
    if (next.layers.length !== m.layers.length) next.head[0].data[1] = next.layers.length;
    return prog.withSegs(next.head.concat(...next.layers));
  }
  function ensure(segs, tag, order) {
    let s = segs.find(x => x.tag === tag);
    if (!s) {
      s = { tag, data: new Uint8Array(SEG_LEN(tag)) };
      const at = segs.findIndex(x => order.indexOf(x.tag) > order.indexOf(tag));
      segs.splice(at < 0 ? segs.length : at, 0, s);
    }
    return s.data;
  }
  const dataOf = (m, layer, tag) => ensure(part(m, layer), tag, layer === PROGRAM ? GLOBAL_ORDER : LAYER_ORDER);

  /** returns the program with one field changed; the value is limited to the range of the field */
  function set(prog, layer, fd, v) {
    const [lo, hi] = limits(prog, layer, fd);
    v = Math.max(lo, Math.min(hi, Math.round(v)));
    if (get(prog, layer, fd) === v) return prog;
    return edit(prog, m => {
      const d = dataOf(m, layer, fd.tag);
      if (fd === TIMBRE) {
        const shown = SHIFTED.map(x => value(d, x));
        writeRaw(d, fd, v);
        SHIFTED.forEach((x, i) => writeShifted(d, x, shown[i]));
      } else if (fd.shiftWith) writeShifted(d, fd, v);
      else writeRaw(d, fd, v);
      if (fd.id === 'globals' && v === fd.on) for (const t of [17, 25, 21, 27]) dataOf(m, PROGRAM, t);
    });
  }
  function writeShifted(d, fd, v) { // limited to what fits in a byte
    writeRaw(d, fd, Math.max(-128, Math.min(127, v - fd.shiftWith * readRaw(d, TIMBRE))));
  }

  const algorithmOf = d => d[ALGORITHM.byte - 1];
  /** blocks of the algorithm of a layer: [{block, width, code, choices, pages: [{block, page}]}] or null if unknown */
  function blocks(prog, layer) {
    const table = ALGORITHMS[algorithmOf(segData(prog, layer, SEG.CAL))];
    if (!table) return null;
    const starts = Object.keys(table).map(Number);
    return starts.map((block, i) => {
      const width = (starts[i + 1] || 5) - block, code = segData(prog, layer, 79 + block)[0];
      const pages = (FUNCTIONS[code] || []).slice(1, 1 + width).map((page, j) => ({ block: block + j, page }));
      return { block, width, code, choices: table[block], pages };
    });
  }
  function resetBlock(d, block, page, keepOutput) {
    const p = PAGES[page] || {}, old = d.slice();
    d.fill(0, 1, 13);
    if (!keepOutput) d[14] = 0; else { d[2] = old[2] & 0xf0; }
    d[1] = (p.initial || 0) & 255; d[3] = p.initialKey || 0;
    if (p.vel) d[7] = 1;
  }
  function putFunction(m, layer, alg, block, width, code) {
    const pages = (FUNCTIONS[code] || []).slice(1);
    for (let i = 0; i < width; i++) {
      const b = block + i, d = dataOf(m, layer, 79 + b);
      resetBlock(d, b, pages[i], b === 4 || (b === 3 && DOUBLE_OUTPUT.has(alg)));
    }
    dataOf(m, layer, 79 + block)[0] = code;
  }
  /** choose another DSP function; the settings of its inputs start from neutral values */
  function setFunction(prog, layer, block, code) {
    const b = (blocks(prog, layer) || []).find(x => x.block === block);
    if (!b || b.code === code || !b.choices.includes(code)) return prog;
    return edit(prog, m => putFunction(m, layer, algorithmOf(dataOf(m, layer, SEG.CAL)), block, b.width, code));
  }
  /** choose another algorithm; functions that it also allows in the same place are kept */
  function setAlgorithm(prog, layer, alg) {
    const old = algorithmOf(segData(prog, layer, SEG.CAL));
    if (!ALGORITHMS[alg] || alg === old) return prog;
    return edit(prog, m => {
      const before = blocks(prog, layer) || [];
      dataOf(m, layer, SEG.CAL)[ALGORITHM.byte - 1] = alg;
      const f3 = dataOf(m, layer, SEG.F3), f4 = dataOf(m, layer, SEG.F4);
      if (DOUBLE_OUTPUT.has(alg) && !DOUBLE_OUTPUT.has(old)) { f3[13] = f4[13]; f3[14] = f4[14]; f3[2] = f4[2] & 0xf0; }
      const table = ALGORITHMS[alg], starts = Object.keys(table).map(Number);
      starts.forEach((block, i) => {
        const was = before.find(b => b.block === block), width = (starts[i + 1] || 5) - block;
        // the inputs of a function are still valid if it was in the same place with the same size
        if (was && was.width === width && table[block].includes(was.code)) return;
        putFunction(m, layer, alg, block, width, table[block][0]);
      });
    });
  }

  function newLayer() { return LAYER_ORDER.filter(t => ![24, 25, 26, 27, 34, 35].includes(t)).map(tag => ({ tag, data: defaultData(tag) })); }
  function newProgram(id, name) {
    const p = new K.KProgram(K.makeHash(id, K.T_PROGRAM), name, null);
    return p.withSegs([SEG.PGM, SEG.FX].map(tag => ({ tag, data: defaultData(tag) })).concat(newLayer()));
  }
  const MAX_LAYERS = 32;
  const checkRoom = m => { if (m.layers.length >= MAX_LAYERS) throw new Error('A program can have ' + MAX_LAYERS + ' layers at most.'); };
  const addLayer = prog => edit(prog, m => { checkRoom(m); m.layers.push(newLayer()); });
  const duplicateLayer = (prog, i) => edit(prog, m => { checkRoom(m); m.layers.splice(i + 1, 0, m.layers[i].map(s => ({ tag: s.tag, data: s.data.slice() }))); });
  const deleteLayer = (prog, i) => edit(prog, m => { if (m.layers.length < 2) throw new Error('A program needs at least one layer.'); m.layers.splice(i, 1); });
  const moveLayer = (prog, from, to) => edit(prog, m => { m.layers.splice(to, 0, ...m.layers.splice(from, 1)); });

  const GLOBALS = PROGRAM_FIELDS.common.find(x => x.id === 'globals'), SHARED = modulators(true).map(m => m.tag);
  /** a program that has only this layer. If the program has Globals on, the layer gets these modulators as its own. */
  const takeLayer = (prog, i) => {
    const global = get(prog, PROGRAM, GLOBALS) === GLOBALS.on;
    return edit(prog, m => {
      if (global) for (const t of SHARED) { const g = m.head.find(s => s.tag === t); dataOf(m, i, t).set(g ? g.data : new Uint8Array(SEG_LEN(t))); }
      m.layers = [m.layers[i]];
    });
  };
  /** adds the layer of a program from takeLayer after the last layer */
  const putLayer = (prog, one) => edit(prog, m => { checkRoom(m); m.layers.push(split(one).layers[0].map(s => ({ tag: s.tag, data: s.data.slice() }))); });
  /** true if a program has Globals on, and this gives other modulators to the layer of a program from takeLayer */
  const sharedDiffer = (prog, one) => get(prog, PROGRAM, GLOBALS) === GLOBALS.on && SHARED.some(t => { const a = segData(prog, PROGRAM, t), b = segData(one, 0, t); return a.some((v, i) => v !== b[i]); });

  return {
    takeLayer, putLayer, sharedDiffer,
    SEG, PROGRAM, MAX_LAYERS, SCALES, SOURCES, SOURCE_GROUPS, ROM_KEYMAPS, ROM_EFFECTS, PAGE_NAMES, FUNCTIONS, ALGORITHMS, DOUBLE_OUTPUT, ALGORITHM, ENV_MODE, ENV_NAMES,
    PROGRAM_FIELDS, LAYER_FIELDS, ENVCTL_FIELDS, envelopeFields, modulators, inputFields, outputFields, usesKeymap, functionName,
    scale, sourceName, sourceAllowed, text, parse, effectHash, effectID, romKeymapName, romEffectName, romList,
    whyNotEditable, split, segData, hasSeg, get, set, limits, edit, blocks, setFunction, setAlgorithm,
    newProgram, addLayer, duplicateLayer, deleteLayer, moveLayer, defaultData
  };
});
