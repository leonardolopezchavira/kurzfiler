/*
 * KurzFiler for macOS — the parameters of a K2000 setup: three zones, each with a program, and one effect for all of them.
 * No dependencies except krz-core and k2-program; works in Node and in the browser. GPL v3 or later.
 *
 * Read from the code of OS 3.87 and checked with real setups. The names of the parameters are those of the setup editor of
 * the K2000 (Musician's Guide, chapter 7). No function changes the setup that it gets; each returns a new one.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./krz-core.js'), require('./k2-program.js'));
  else root.K2U = factory(root.KRZ, root.K2P);
})(typeof self !== 'undefined' ? self : this, function (K, P) {
  'use strict';
  const ZONES = K.SETUP_ZONES, ALL = -1;                   // ALL: a parameter for all zones
  const MODES = ['Both', 'MIDI', 'Local', 'Off'], OFF = 3;
  const CONTROL_OFF = 128, MAX_PROGRAM = 999;

  // ---------------------------------------------------------------- built-in programs 1 to 199
  const ROM_PROGRAMS = ("Acoustic Piano|Stage Piano|BriteGrand|ClassicPiano&Vox|Ballad Pno&Str|Rock Piano 1|Honky-Tonk|E Grand & Pad|Classic E Piano|Dyno E Piano|E Piano PF|Suitcase E Pno|" +
    "Brite Klav|Match Stick|Big PWM|Matrix 12|OBX Braz 4|Memorymoog 4|Prophet Pulse 2|Prophet Square 2|New Shaper|Klicomp tree|Digicomp|Da Clav|Simpilton|Synth Caliope|" +
    "Chiffloots|Bamboo Voices|Hyper Guitar|Dreamers|Pluxichord|Fluty Lead|Gooshy Lead|Orient Wind|DC Lead|Duke's Lead|FM Harmonica|Mini Lead Poly|AlaZawi|JR's Lead|" +
    "Funky Lead|Hammeron Synth|Synthitar Lead|Modular Lead|Prophet Sync|Brt Saxy Lead|Don Corllione'|Studio Kit 1|Studio Kit 2 MW|2 Live Kits MW|Rock Kit|Jazz Kit|Reggae Kit|Light Kit|" +
    "Garage Kit MW|Techno Kit|General MIDI Kit|Slam'n Drums|Perc Section MW|Industry Set|Techno Loops|Rhythmatic|Dualimba|TouchDrums|Hand Drums|Dynamic Perc|Mark Tree|Bell Player|" +
    "Marimba|Excited Marimba|Dual E Bass|Warm Bass|Sustain E Bass|Ripper Bass|Yama Bass|Synth Fretless|Fretless Lead|Moogy Bass 1|Moogy Bass 2|Mix Bass|Tite Rave Bass|Synth Bass|" +
    "House Bass|Acoustic Guitar|Steel Str Guitar|12-str Guitar|Strummer Guitar|Slo Chorus Gtr|Captain Crunch|Smooth Lead|Dist Harmonics|Kotolin|Cee Tuar|Green Acres|Perc Organ 2500|Ballad Organ 2|" +
    "Gospel Organ|Drive Organ|Rotating B's&M's|Cheeze|Tamborgan|Organ Pad|Chiffy Pipes|Offertory|Pedal Pipes|Church Organ|Resorgan|Fast Strings|Att ctl Fast Str|Att ctl Med Str|" +
    "SfzTrem Strings|ClassicalStrings|SloClassical Str|Silk Strings|Fast Violin|Slo Solo Cello|Stereo Slo Str|Cathedral Choir|Mixed Choir|The Choir|Wendy's Flute|Treble Flute|Baroque Flute|Soft Tenor Sax|" +
    "Fast Solo Tenor|Dynamic Trumpet|Miles Unmuted|Strght Mute Trpt|Almost Muted|Solo Trombone|Sfz Bone|Trumpet Section|Hip Brass|Brt Miami Brass|Orchestral Brass|Sax Section|Dyn Big Band|Flute & Slo Str|" +
    "Horn&Flute w/Str|DynamicOrchestra|Touch Orchestra|Slo Ensemble|W Tell Orchestra|Jazz Band|Rock Quartet|Gargantuanism|Tranquil Pluck|The Chase|Enterprize|Magic Orchestra|Passion Source|Microwave|" +
    "Fuzz Lite|Solina Phaze|Arystal|Timershift|Aurora|Gongers|Arrakis Grand|Sisternal|PPG 4|Pseudomento MW|Big Strings|Spaced|Digital Choir|Meditation Pad|" +
    "The Cymbal Sings|Slo FlangeStrngs|Lushlife|Crystal too|Multi Marimba|Wave Power|Noo Mutes|Hammer Violin|Mallet Flutes|Malletoo|Ethereal Echos|Padifier|Spaced Inn|Glass Bow|" +
    "Angel Pass|In the Air|Matrix Mellostr|Ethereal Strings|Dawning|Synth Strings|Choir Fixer|Shine On|ChoirStrings|Launch Pad|cymbal thing|a no way CS|Environments|Gremlin Group|" +
    "Thunder Storm|Northern Winds|Doomsday|Click|Default Program").split('|');
  const romProgramName = id => ROM_PROGRAMS[id - 1] || null;

  // ---------------------------------------------------------------- the values of the six controllers
  /** the name that the K2000 shows for a controller number in a setup. Some differ from those in a program. */
  const OTHER = { 0: 'MPress', 96: 'DataInc', 97: 'DataDec', 102: 'Play/Stp', 103: 'Rec/Stop', 120: 'Panic2', 123: 'Panic', 128: 'Off' };
  const controlName = v => OTHER[v] || (v < 32 || (v > 63 && v < 96) ? P.SOURCES[v] : v < 128 ? 'MIDI' + String(v).padStart(2, '0') : 'control ' + v);
  const COMMON = [128, 0, 1, 2, 4, 6, 7, 10, 11, 5, 64, 66, 67, 65];
  const CONTROLS = [['Common', COMMON], ['All MIDI controllers', Array.from({ length: 128 }, (_, v) => v).filter(v => !COMMON.includes(v))]];

  // ---------------------------------------------------------------- parameters
  /**
   * at: the byte of the zone or of the head; kind: 'program' (two bytes), 'note', 'number', 'control', 'effect', 'list' or 'flag'.
   * decode and encode are for values that the setup keeps in another form. mask: the bits of the byte that belong to the parameter.
   */
  const signed = { decode: b => b > 127 ? b - 256 : b, encode: v => v & 255 };
  const flag = bit => ({ kind: 'flag', at: 6, mask: 1 << bit, decode: b => b >> bit & 1, encode: v => v ? 1 << bit : 0, min: 0, max: 1 });
  // a volume of 0 in the setup is full volume, and 127 is off
  const volume = { decode: b => b === 0 ? 127 : b === 127 ? 0 : b, encode: v => v === 127 ? 0 : v === 0 ? 127 : v };
  const FIELDS = {
    program: { label: 'Program', at: 2, kind: 'program', min: 0, max: MAX_PROGRAM },
    channel: { label: 'MIDI channel', at: 1, kind: 'number', min: 1, max: 16 },
    mode: { label: 'Mode', at: 6, kind: 'list', mask: 3, options: MODES, min: 0, max: 3 },
    programChange: { label: 'Program change', ...flag(2) },
    pitchBend: { label: 'Pitch bend', ...flag(3) },
    low: { label: 'Low key', at: 4, kind: 'note', min: 0, max: 127 },
    high: { label: 'High key', at: 5, kind: 'note', min: 0, max: 127 },
    transpose: { label: 'Transpose', at: 7, kind: 'number', unit: 'ST', min: -60, max: 60, big: 12, ...signed },
    volume: { label: 'Volume', at: 15, kind: 'number', min: 0, max: 127, big: 10, zero: 'Off', ...volume },
    press: { label: 'Pressure', at: 8, kind: 'control', min: 0, max: 128 },
    modWheel: { label: 'Mod wheel', at: 9, kind: 'control', min: 0, max: 128 },
    pedal: { label: 'Control pedal', at: 10, kind: 'control', min: 0, max: 128 },
    slider: { label: 'Slider', at: 11, kind: 'control', min: 0, max: 128 },
    switch1: { label: 'Foot switch 1', at: 12, kind: 'control', min: 0, max: 128 },
    switch2: { label: 'Foot switch 2', at: 13, kind: 'control', min: 0, max: 128 },
    effect: { label: 'Effect', at: 2, kind: 'effect', all: true, min: 1, max: 127 },
    mix: { label: 'Wet/Dry mix', at: 3, kind: 'number', unit: '%', all: true, min: 0, max: 100, big: 10 }
  };
  for (const id in FIELDS) FIELDS[id].id = id;
  const CONTROLLERS = ['press', 'modWheel', 'pedal', 'slider', 'switch1', 'switch2'];

  const place = (f, zone) => f.all ? f.at : K.SETUP_HEAD + zone * K.SETUP_ZONE + f.at;
  function get(setup, zone, id) {
    const f = FIELDS[id], at = place(f, zone), d = setup.data;
    if (f.kind === 'program') return d[at] << 8 | d[at + 1];
    const b = f.mask ? d[at] & f.mask : d[at];
    return f.decode ? f.decode(b) : b;
  }
  /** the setup with a new value; the same setup if nothing changes. A value outside the limits becomes the nearest one. */
  function set(setup, zone, id, value) {
    const f = FIELDS[id], v = Math.max(f.min, Math.min(f.max, Math.round(value))), at = place(f, zone);
    if (v === get(setup, zone, id)) return setup;
    const d = setup.data.slice();
    if (f.kind === 'program') { d[at] = v >> 8; d[at + 1] = v & 255; }
    else { const b = f.encode ? f.encode(v) : v; d[at] = f.mask ? d[at] & ~f.mask | b : b; }
    return setup.withData(d);
  }
  /** sets both keys of a zone. They change places if the low key is higher. */
  const setKeys = (setup, zone, a, b) => set(set(setup, zone, 'low', Math.min(a, b)), zone, 'high', Math.max(a, b));
  /** sets the program of a zone, and turns the zone on if it is off */
  function setProgram(setup, zone, id) {
    const s = set(setup, zone, 'program', id);
    return id && get(s, zone, 'mode') === OFF ? set(s, zone, 'mode', 0) : s;
  }
  function text(id, v) {
    const f = FIELDS[id];
    if (f.kind === 'note') return K.noteName(v);
    if (f.kind === 'control') return controlName(v);
    if (f.kind === 'list') return f.options[v];
    return v === 0 && f.zero ? f.zero : v + (f.unit || '');
  }
  /** the value of a text that the user typed, or null */
  function parse(id, t) {
    const f = FIELDS[id], s = String(t).trim().replace('−', '-');
    if (f.zero && s.toLowerCase() === f.zero.toLowerCase()) return 0;
    if (f.kind === 'note') { let n; try { n = K.parseNote(s); } catch (e) { return null; } return Number.isInteger(n) && n >= 0 && n <= 127 ? n : null; }
    const m = /^([+-]?\d+)\s*(st|%)?$/i.exec(s); return m ? Math.max(f.min, Math.min(f.max, +m[1])) : null;
  }

  // ---------------------------------------------------------------- setups
  /** null, or why the setup editor cannot open this object */
  function whyNotEditable(o) {
    if (o && o.type === K.T_SETUP_K25) return 'This is a setup of the K2500 or K2600. KurzFiler edits only setups of the K2000.';
    if (!(o instanceof K.KSetup)) return 'This is not a K2000 setup.';
    return o.problem ? 'KurzFiler does not know the form of its data: ' + o.problem + '.' : null;
  }
  const isOn = (setup, zone) => setup.zoneOn(zone);
  /** true if the zone plays a program of the K2000 itself */
  const isLocal = (setup, zone) => [0, 2].includes(get(setup, zone, 'mode'));
  const zones = [...Array(ZONES).keys()];
  /** a new setup with up to three programs, one for each zone. All zones have the full keyboard. The other values are those of the "Basic Setup" of the K2000. */
  function newSetup(id, name, programs = [1]) {
    const zone = z => [3 + z, 1 + z, 0, 0, 0, 127, 15, 0, 0, 1, 4, 6, 64, 66, 0, 0];
    let s = new K.KSetup(K.makeHash(id, K.T_SETUP), name, Uint8Array.from([15, 0, 1, 40, 0, 0, 0, 0, ...zones.flatMap(zone)]));
    programs.slice(0, ZONES).forEach((p, z) => { s = setProgram(s, z, p); });
    return s;
  }
  /** pairs of zones [a, b] that play two different programs on one channel. A channel has only one program, so one of them is not heard. */
  function conflicts(setup) {
    const l = zones.filter(z => isLocal(setup, z) && get(setup, z, 'program')), out = [];
    for (const a of l) for (const b of l) if (a < b && get(setup, a, 'channel') === get(setup, b, 'channel') && get(setup, a, 'program') !== get(setup, b, 'program')) out.push([a, b]);
    return out;
  }
  /** a channel that no other zone uses */
  const freeChannel = (setup, zone) => { const used = zones.filter(z => z !== zone).map(z => get(setup, z, 'channel')); return Array.from({ length: 16 }, (_, i) => i + 1).find(c => !used.includes(c)); };
  /** the programs of the K2000 that the setup plays */
  const programs = setup => [...new Set(zones.filter(z => isLocal(setup, z)).map(z => get(setup, z, 'program')).filter(Boolean))];

  return { ZONES, ALL, MODES, OFF, CONTROL_OFF, ROM_PROGRAMS, FIELDS, CONTROLLERS, CONTROLS, controlName, romProgramName, get, set, setKeys, setProgram, text, parse, whyNotEditable, isOn, isLocal, zones, newSetup, conflicts, freeChannel, programs };
});
