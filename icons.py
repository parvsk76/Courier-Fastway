"""Animated SVG icon library, logo, favicon and hero scene.
Icons are inline SVG (64x64). Colours come from CSS variables so they follow the theme:
  .a = primary fill   .b = accent fill   .c = soft fill   .sa/.sb = strokes
Animations live in src/assets/style.css (classes like .ic-plane .plane).
"""

ICONS = {
"plane": '''<g class="sp"><path class="b" d="M2 44h12M6 50h10M10 38h8" stroke-width="3" stroke-linecap="round" fill="none" style="stroke:var(--i2)"/></g>
<g class="plane"><path class="a" d="M12 33 28 29 40 9h7L41 29l11-1c6 0 8 5 2 7l-13 2 6 17h-7L28 38l-16 0z"/><path class="c" d="M44 31l7-.5" style="stroke:#fff;stroke-width:2;stroke-linecap:round"/></g>''',

"truck": '''<g class="truck"><rect class="a" x="4" y="18" width="34" height="26" rx="4"/><path class="b" d="M38 26h10l9 9v9H38z"/><path class="c" d="M43 30h4l5 5h-9z"/><path d="M10 26h22M10 32h14" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".7"/>
<g class="wheel" style="transform-origin:16px 47px"><circle cx="16" cy="47" r="7" fill="#1b1f3b"/><circle cx="16" cy="47" r="3" fill="#fff"/><path d="M16 41v12M10 47h12" stroke="#fff" stroke-width="1.6"/></g>
<g class="wheel" style="transform-origin:47px 47px"><circle cx="47" cy="47" r="7" fill="#1b1f3b"/><circle cx="47" cy="47" r="3" fill="#fff"/><path d="M47 41v12M41 47h12" stroke="#fff" stroke-width="1.6"/></g></g>
<path class="sp" d="M0 24h6M0 31h4M2 38h4" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/>''',

"pallet": '''<rect class="b" x="6" y="50" width="52" height="5" rx="1.5"/><rect class="b" x="10" y="45" width="8" height="5"/><rect class="b" x="28" y="45" width="8" height="5"/><rect class="b" x="46" y="45" width="8" height="5"/>
<rect class="a" x="8" y="28" width="23" height="17" rx="2"/><rect class="c sa" x="33" y="28" width="23" height="17" rx="2" style="stroke:var(--i1);stroke-width:2.5"/>
<g class="topbox"><rect class="b" x="20" y="9" width="24" height="18" rx="2"/><path d="M32 9v18" stroke="#fff" stroke-width="3"/></g><path d="M19 28v17" stroke="#fff" stroke-width="3" opacity=".6"/>''',

"clock": '''<circle class="c" cx="32" cy="34" r="23" style="stroke:var(--i1);stroke-width:4"/><path d="M32 16v4M32 48v4M14 34h4M46 34h4" stroke="var(--i1)" stroke-width="3" stroke-linecap="round"/>
<g class="hand-m" style="transform-origin:32px 34px"><path d="M32 34V19" stroke="var(--i2)" stroke-width="3.5" stroke-linecap="round"/></g>
<g class="hand-h" style="transform-origin:32px 34px"><path d="M32 34l9 5" stroke="var(--i1)" stroke-width="4" stroke-linecap="round"/></g><circle cx="32" cy="34" r="3" fill="var(--i1)"/>
<path class="a" d="M10 11l7-4 3 6zM54 11l-7-4-3 6z"/>''',

"document": '''<path class="c" d="M14 6h26l12 12v40H14z" style="stroke:var(--i1);stroke-width:3;stroke-linejoin:round"/><path class="a" d="M40 6v12h12z"/>
<path class="ln l1" d="M21 28h22" stroke="var(--i2)" stroke-width="3.5" stroke-linecap="round"/><path class="ln l2" d="M21 36h22" stroke="var(--i1)" stroke-width="3.5" stroke-linecap="round"/><path class="ln l3" d="M21 44h12" stroke="var(--i1)" stroke-width="3.5" stroke-linecap="round"/>
<circle class="seal" cx="44" cy="48" r="7" fill="var(--i2)"/><path d="M41 48l2.5 2.5L48 45" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>''',

"globe": '''<circle class="c" cx="32" cy="32" r="23" style="stroke:var(--i1);stroke-width:3.5"/>
<g class="meridian" style="transform-origin:32px 32px"><ellipse cx="32" cy="32" rx="10" ry="23" fill="none" stroke="var(--i1)" stroke-width="3"/></g>
<path d="M9 32h46M13 20h38M13 44h38" stroke="var(--i1)" stroke-width="2.5" fill="none"/>
<g class="orbit" style="transform-origin:32px 32px"><circle cx="32" cy="5" r="4.5" fill="var(--i2)"/></g>''',

"cart": '''<g class="cart"><path class="sa" d="M4 10h8l6 28h30l5-20H15" fill="none" style="stroke:var(--i1);stroke-width:4;stroke-linecap:round;stroke-linejoin:round"/>
<path class="c" d="M16 20h36l-4 16H20z"/><rect class="b boxy" x="26" y="12" width="14" height="14" rx="2"/><path d="M33 12v14" stroke="#fff" stroke-width="2.5"/>
<circle class="wh" cx="22" cy="50" r="5" fill="var(--i1)"/><circle class="wh" cx="44" cy="50" r="5" fill="var(--i1)"/></g>''',

"building": '''<rect class="a" x="12" y="8" width="26" height="48" rx="3"/><rect class="b" x="38" y="24" width="16" height="32" rx="3"/>
<g class="win"><rect x="17" y="14" width="6" height="6" rx="1" fill="#fff"/><rect x="27" y="14" width="6" height="6" rx="1" fill="#fff"/><rect x="17" y="26" width="6" height="6" rx="1" fill="#fff"/><rect x="27" y="26" width="6" height="6" rx="1" fill="#fff"/><rect x="17" y="38" width="6" height="6" rx="1" fill="#fff"/><rect x="27" y="38" width="6" height="6" rx="1" fill="#fff"/><rect x="43" y="30" width="6" height="6" rx="1" fill="#fff"/><rect x="43" y="42" width="6" height="6" rx="1" fill="#fff"/></g>
<rect x="22" y="48" width="8" height="8" fill="#fff" opacity=".85"/>''',

"box": '''<path class="c" d="M8 22 32 12l24 10v26L32 58 8 48z" style="stroke:var(--i1);stroke-width:3;stroke-linejoin:round"/>
<path class="a" d="M8 22l24 10 24-10-24-10z"/><path d="M32 32v26" stroke="var(--i1)" stroke-width="3"/><path class="b tape" d="M20 17l24 10v7L20 24z"/>
<g class="spark"><path d="M52 6v8M48 10h8" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/><path d="M8 4v6M5 7h6" stroke="var(--i1)" stroke-width="2.5" stroke-linecap="round"/></g>''',

"receipt": '''<path class="c" d="M14 6h36v52l-6-4-6 4-6-4-6 4-6-4-6 4z" style="stroke:var(--i1);stroke-width:3;stroke-linejoin:round"/>
<path d="M22 18h20M22 26h20M22 34h10" stroke="var(--i1)" stroke-width="3" stroke-linecap="round"/>
<circle class="badge" cx="44" cy="40" r="8" fill="var(--i2)"/><path class="tick" d="M40 40l3 3 5-6" stroke="#fff" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>''',

"scale": '''<rect class="a" x="8" y="40" width="48" height="14" rx="4"/><path class="c" d="M16 40V30a16 16 0 0 1 32 0v10z" style="stroke:var(--i1);stroke-width:3"/>
<circle cx="32" cy="32" r="3" fill="var(--i1)"/><g class="needle" style="transform-origin:32px 32px"><path d="M32 32V19" stroke="var(--i2)" stroke-width="3.5" stroke-linecap="round"/></g>
<path d="M22 24l2 2M42 24l-2 2M32 18v3" stroke="var(--i1)" stroke-width="2" stroke-linecap="round"/>''',

"ban": '''<g class="boxban"><path class="c" d="M12 24 32 16l20 8v20L32 52 12 44z" style="stroke:var(--i1);stroke-width:3;stroke-linejoin:round"/><path d="M12 24l20 8 20-8M32 32v20" stroke="var(--i1)" stroke-width="2.5" fill="none"/></g>
<g class="slash"><circle cx="32" cy="32" r="26" fill="none" stroke="#ef4a5f" stroke-width="5"/><path d="M14 50 50 14" stroke="#ef4a5f" stroke-width="5" stroke-linecap="round"/></g>''',

"checklist": '''<rect class="c" x="12" y="8" width="40" height="50" rx="5" style="stroke:var(--i1);stroke-width:3"/><rect class="a" x="22" y="4" width="20" height="9" rx="3"/>
<g class="ck1"><path d="M19 26l3 3 5-6" stroke="var(--i2)" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g><path d="M32 26h13" stroke="var(--i1)" stroke-width="3" stroke-linecap="round"/>
<g class="ck2"><path d="M19 37l3 3 5-6" stroke="var(--i2)" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g><path d="M32 37h13" stroke="var(--i1)" stroke-width="3" stroke-linecap="round"/>
<g class="ck3"><path d="M19 48l3 3 5-6" stroke="var(--i2)" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g><path d="M32 48h13" stroke="var(--i1)" stroke-width="3" stroke-linecap="round"/>''',

"shield": '''<g class="shield"><path class="a" d="M32 5 10 13v17c0 14 9 24 22 29 13-5 22-15 22-29V13z"/><path class="tick" d="M21 32l8 8 15-17" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>''',

"tag": '''<g class="tagswing" style="transform-origin:32px 6px"><path class="a" d="M32 6 52 14v22L32 58 12 36V14z" style="stroke-linejoin:round"/><circle cx="32" cy="18" r="3.5" fill="#fff"/><text x="32" y="45" text-anchor="middle" font-size="22" font-weight="800" fill="#fff" font-family="sans-serif">\u20b9</text></g>''',

"lock": '''<g class="shackle" style="transform-origin:32px 26px"><path d="M20 28v-8a12 12 0 0 1 24 0v8" fill="none" stroke="var(--i1)" stroke-width="5" stroke-linecap="round"/></g>
<rect class="a" x="12" y="28" width="40" height="28" rx="6"/><circle cx="32" cy="41" r="4.5" fill="#fff"/><path d="M32 44v6" stroke="#fff" stroke-width="3" stroke-linecap="round"/>''',

"cookie": '''<g class="spin" style="transform-origin:32px 32px"><path class="c" d="M32 6a26 26 0 1 0 26 26 10 10 0 0 1-10-10 10 10 0 0 1-10-10 10 10 0 0 1-6-6z" style="stroke:var(--i1);stroke-width:3"/>
<circle cx="22" cy="28" r="3.5" fill="var(--i1)"/><circle cx="30" cy="42" r="3.5" fill="var(--i2)"/><circle cx="44" cy="40" r="3" fill="var(--i1)"/><circle cx="20" cy="44" r="2.5" fill="var(--i2)"/><circle cx="36" cy="22" r="2.5" fill="var(--i2)"/></g>''',

"alert": '''<g class="bounce"><path class="b" d="M32 6 60 54H4z" style="stroke:var(--i2);stroke-width:4;stroke-linejoin:round"/><path d="M32 22v17" stroke="#fff" stroke-width="5" stroke-linecap="round"/><circle cx="32" cy="46" r="3" fill="#fff"/></g>''',

"headset": '''<path d="M10 36v-4a22 22 0 0 1 44 0v4" fill="none" stroke="var(--i1)" stroke-width="5" stroke-linecap="round"/>
<rect class="a" x="6" y="34" width="11" height="17" rx="5"/><rect class="a" x="47" y="34" width="11" height="17" rx="5"/>
<path d="M52 51c0 6-6 8-14 8" fill="none" stroke="var(--i2)" stroke-width="3.5" stroke-linecap="round"/><rect class="b" x="30" y="55" width="10" height="7" rx="3"/>
<g class="wave"><path d="M23 28a9 9 0 0 1 18 0" fill="none" stroke="var(--i2)" stroke-width="2.5" stroke-linecap="round"/><path d="M27 28a5 5 0 0 1 10 0" fill="none" stroke="var(--i2)" stroke-width="2.5" stroke-linecap="round"/></g>''',

"percent": '''<g class="spin" style="transform-origin:32px 32px"><path class="b" d="M32 4l6 5 8-1 3 7 7 4-1 8 4 7-5 6 1 8-8 2-4 7-8-3-8 3-4-7-8-2 1-8-5-6 4-7-1-8 7-4 3-7 8 1z"/></g>
<circle cx="24" cy="25" r="4.5" fill="#fff"/><circle cx="40" cy="39" r="4.5" fill="#fff"/><path d="M42 22 22 42" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>''',

"refund": '''<g class="spin" style="transform-origin:32px 32px"><path d="M52 32a20 20 0 1 1-6-14" fill="none" stroke="var(--i1)" stroke-width="5" stroke-linecap="round"/><path class="a" d="M54 8v16H38z"/></g>
<circle class="b" cx="32" cy="32" r="10"/><text x="32" y="38" text-anchor="middle" font-size="16" font-weight="800" fill="#fff" font-family="sans-serif">\u20b9</text>''',

"route": '''<path class="dash" d="M14 46C14 28 50 40 50 20" fill="none" stroke="var(--i1)" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="2 8"/>
<circle class="a" cx="14" cy="48" r="7"/><circle cx="14" cy="48" r="3" fill="#fff"/>
<g class="pinb"><path class="b" d="M50 6a10 10 0 0 0-10 10c0 8 10 18 10 18s10-10 10-18A10 10 0 0 0 50 6z"/><circle cx="50" cy="16" r="3.5" fill="#fff"/></g>''',

"card": '''<rect class="a" x="4" y="14" width="56" height="36" rx="6"/><rect x="4" y="22" width="56" height="8" fill="#1b1f3b" opacity=".35"/><rect class="b" x="10" y="36" width="14" height="9" rx="2"/><path d="M32 42h20" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".8"/>
<rect class="shine" x="-20" y="10" width="14" height="44" fill="#fff" opacity=".35" transform="skewX(-20)"/>''',

"phone": '''<g class="ring"><path class="a" d="M16 6h10l4 12-6 4a34 34 0 0 0 18 18l4-6 12 4v10a6 6 0 0 1-6 6C28 54 10 36 10 12a6 6 0 0 1 6-6z"/></g><g class="wave"><path d="M40 8a16 16 0 0 1 16 16M40 17a8 8 0 0 1 8 8" fill="none" stroke="var(--i2)" stroke-width="3.5" stroke-linecap="round"/></g>''',

"mail": '''<rect class="c" x="6" y="14" width="52" height="38" rx="6" style="stroke:var(--i1);stroke-width:3.5"/><path class="flap" d="M8 18l24 18 24-18" fill="none" stroke="var(--i2)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" style="transform-origin:32px 18px"/>''',

"pin": '''<ellipse class="shadow" cx="32" cy="57" rx="12" ry="3.5" fill="var(--i1)" opacity=".2"/><g class="pinb"><path class="a" d="M32 4a18 18 0 0 0-18 18c0 14 18 32 18 32s18-18 18-32A18 18 0 0 0 32 4z"/><circle cx="32" cy="22" r="7" fill="#fff"/></g>''',

"search": '''<g class="mag"><circle class="c" cx="27" cy="27" r="17" style="stroke:var(--i1);stroke-width:5"/><path d="M40 40l16 16" stroke="var(--i2)" stroke-width="7" stroke-linecap="round"/><path d="M18 24a10 10 0 0 1 9-8" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/></g>''',

"rupee": '''<g class="coin" style="transform-origin:32px 32px"><circle class="b" cx="32" cy="32" r="24"/><circle cx="32" cy="32" r="19" fill="none" stroke="#fff" stroke-width="2" opacity=".6"/><text x="32" y="42" text-anchor="middle" font-size="28" font-weight="800" fill="#fff" font-family="sans-serif">\u20b9</text></g>''',

"calc": '''<rect class="a" x="10" y="4" width="44" height="56" rx="7"/><rect class="c" x="16" y="10" width="32" height="14" rx="3"/>
<g class="keys"><rect x="16" y="30" width="8" height="8" rx="2" fill="#fff"/><rect x="28" y="30" width="8" height="8" rx="2" fill="#fff"/><rect x="40" y="30" width="8" height="8" rx="2" fill="var(--i2)"/><rect x="16" y="42" width="8" height="8" rx="2" fill="#fff"/><rect x="28" y="42" width="8" height="8" rx="2" fill="#fff"/><rect x="40" y="42" width="8" height="8" rx="2" fill="var(--i2)"/></g>''',

"track": '''<circle class="radar" cx="32" cy="32" r="12" fill="none" stroke="var(--i2)" stroke-width="3"/><circle class="radar r2" cx="32" cy="32" r="12" fill="none" stroke="var(--i2)" stroke-width="3"/>
<g class="pinb"><path class="a" d="M32 8a14 14 0 0 0-14 14c0 11 14 26 14 26s14-15 14-26A14 14 0 0 0 32 8z"/><circle cx="32" cy="22" r="5" fill="#fff"/></g><rect class="b" x="14" y="52" width="36" height="5" rx="2.5"/>''',

"bolt": '''<g class="flash"><path class="b" d="M36 3 12 36h16l-4 25 28-36H36z" style="stroke:var(--i1);stroke-width:2.5;stroke-linejoin:round"/></g>''',

"check": '''<circle class="a" cx="32" cy="32" r="26"/><path class="tick" d="M19 33l9 9 18-20" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>''',

"star": '''<g class="spin" style="transform-origin:32px 34px"><path class="b" d="M32 4l8 17 19 2-14 13 4 19-17-10-17 10 4-19L5 23l19-2z" stroke-linejoin="round"/></g>''',

"whatsapp": '''<g class="bounce"><path class="a" d="M32 5a26 26 0 0 0-22 40l-4 13 14-4A26 26 0 1 0 32 5z"/><path d="M23 21c-2 3-1 8 4 14s10 8 14 6c2-1 3-3 2-4l-4-3c-1-1-2 0-3 1-3-1-6-4-8-8 1-1 2-2 1-3l-3-4c-1-1-2 0-3 1z" fill="#fff"/></g>''',

"form": '''<rect class="c" x="10" y="8" width="38" height="50" rx="5" style="stroke:var(--i1);stroke-width:3"/><path d="M18 22h22M18 32h22M18 42h12" stroke="var(--i1)" stroke-width="3" stroke-linecap="round"/>
<g class="pen"><path class="b" d="M44 28l12 12-14 14-12 2 2-12z" stroke-linejoin="round"/><path d="M44 28l4-4 12 12-4 4z" fill="var(--i1)"/></g>''',

"home": '''<path class="a" d="M6 32 32 8l26 24z"/><path class="c" d="M12 30v26h40V30L32 14z" style="stroke:var(--i1);stroke-width:3;stroke-linejoin:round"/><rect class="b door" x="26" y="38" width="12" height="18" rx="2"/><rect x="40" y="10" width="7" height="14" fill="var(--i2)"/>''',

"pickup": '''<g class="lift"><rect class="b" x="22" y="6" width="20" height="18" rx="2"/><path d="M32 6v18" stroke="#fff" stroke-width="3"/></g>
<rect class="a" x="4" y="30" width="38" height="20" rx="4"/><path class="b" d="M42 36h8l8 8v6H42z"/><circle cx="16" cy="52" r="6" fill="#1b1f3b"/><circle cx="48" cy="52" r="6" fill="#1b1f3b"/><circle cx="16" cy="52" r="2.5" fill="#fff"/><circle cx="48" cy="52" r="2.5" fill="#fff"/>''',

"ship": '''<g class="shipb"><rect class="b" x="14" y="22" width="10" height="9" rx="1.5"/><rect class="a" x="25" y="22" width="10" height="9" rx="1.5"/><rect class="c" x="36" y="22" width="10" height="9" rx="1.5" style="stroke:var(--i1);stroke-width:2"/><rect class="a" x="19" y="13" width="10" height="9" rx="1.5"/><rect class="b" x="30" y="13" width="10" height="9" rx="1.5"/><path class="a" d="M6 34h52l-8 14H14z"/><rect x="47" y="15" width="7" height="11" rx="1.5" fill="var(--i2)"/></g><path class="wavy" d="M0 53c6-5 10-5 15 0s10 5 15 0 10-5 15 0 10 5 15 0" fill="none" stroke="var(--i1)" stroke-width="3.5" stroke-linecap="round"/>''',

"snow": '''<g class="spin" style="transform-origin:32px 32px"><path d="M32 6v52M9.5 19l45 26M9.5 45l45-26" stroke="var(--i1)" stroke-width="4.5" stroke-linecap="round"/><path d="M26 10l6 6 6-6M26 54l6-6 6 6M10 28l8 2-2 8M54 36l-8-2 2-8M10 36l8-2-2-8M54 28l-8 2 2 8" fill="none" stroke="var(--i2)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></g><circle class="b" cx="32" cy="32" r="5"/>''',

"road": '''<path class="a" d="M22 6h20l16 52H6z"/><path class="dash" d="M32 8v48" stroke="#fff" stroke-width="4" stroke-dasharray="6 7" fill="none"/><g class="truck"><rect class="b" x="24" y="30" width="16" height="13" rx="3"/><rect class="c" x="26" y="33" width="12" height="4" rx="1"/></g><path d="M3 59h58" stroke="var(--i2)" stroke-width="3" stroke-linecap="round"/>''',

"cargo": '''<g class="plane"><path class="a" d="M12 24 26 21 36 6h6l-5 15 9-1c5 0 6 4 1 5l-10 2 5 13h-6L26 29l-14 0z"/></g><g class="topbox"><rect class="b" x="12" y="42" width="22" height="16" rx="2"/><path d="M23 42v16" stroke="#fff" stroke-width="3"/></g><rect class="c" x="40" y="46" width="16" height="12" rx="2" style="stroke:var(--i1);stroke-width:2.5"/>''',

"user": '''<circle class="a" cx="32" cy="22" r="12"/><path class="b" d="M8 58c2-14 12-20 24-20s22 6 24 20z"/>''',

"menu": '''<path d="M10 18h44M10 32h44M10 46h44" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>''',
"close": '''<path d="M14 14l36 36M50 14 14 50" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>''',
"arrow": '''<path d="M12 32h38M36 18l14 14-14 14" fill="none" stroke="currentColor" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>''',
"clock-small": '''<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="5"/><path d="M32 18v15l10 6" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round"/>''',
}

# icon assigned to each content slug
SLUG_ICONS = {
    "dart-apex": "cargo", "air-cargo-charters": "plane", "road-freight-express-pallet": "road", "sea-freight-by-ship": "ship", "temperature-controlled-logistics": "snow",
    "air-vs-road-vs-sea-which-courier-mode-to-choose": "route", "blue-dart-services-explained-priority-apex-surface": "plane", "sea-freight-from-india-by-ship-beginners-guide": "ship",
    "freight-cargo-and-sea-shipping-policy": "ship",
    # services
    "domestic-express": "plane", "surface-cargo": "truck", "heavy-cargo-apex": "pallet", "time-definite": "clock",
    "document-courier": "document", "international-express": "globe", "ecommerce-cod-reverse": "cart", "corporate-bulk": "building",
    # guides
    "how-to-pack-fragile-items-for-courier": "box", "e-way-bill-for-courier-shipments-india": "receipt",
    "volumetric-weight-and-courier-charges-explained": "scale", "prohibited-and-restricted-items-courier-india": "ban",
    "how-to-book-a-courier-pickup-online-checklist": "checklist", "international-courier-from-india-documents-and-customs": "globe",
    "courier-tips-for-online-sellers-cod-rto-reverse-pickup": "cart", "how-to-file-a-courier-claim-for-lost-or-damaged-shipment": "shield",
    # policies
    "terms-and-conditions": "document", "privacy-policy": "lock", "cookie-policy": "cookie", "disclaimer": "alert",
    "grievance-redressal": "headset", "tax-charges-and-gst-disclaimer": "percent", "refund-and-cancellation-policy": "refund",
    "shipping-and-delivery-policy": "route", "prohibited-and-restricted-items": "ban", "item-wise-shipping-policy": "pallet",
    "liability-claims-and-insurance-policy": "shield", "payment-policy": "card",
}


def icon(name, cls="", label=None):
    inner = ICONS.get(name, ICONS["box"])
    aria = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true" focusable="false"'
    return f'<svg class="ic ic-{name} {cls}" viewBox="0 0 64 64" {aria}>{inner}</svg>'


# ---------------------------------------------------------------- logo
GRAD = '<linearGradient id="%s" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a1f"/><stop offset=".5" stop-color="#ff3d81"/><stop offset="1" stop-color="#6c4dff"/></linearGradient>'


def logo_mark_inner(gid="lg"):
    return (f'<defs>{GRAD % gid}</defs><rect width="64" height="64" rx="16" fill="url(#{gid})"/>'
            '<path d="M8 26h9M5 33h12M9 40h8" stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"/>'
            '<path d="M21 24 38 17l17 7v18L38 49 21 42z" fill="#fff"/><path d="M21 24l17 7 17-7" fill="none" stroke="#ff3d81" stroke-width="2.4" stroke-linejoin="round"/>'
            '<path d="M38 31v18" stroke="#ff3d81" stroke-width="2.4"/><path d="M29.5 20.6 46.5 27.6v6l-17-7z" fill="#ffb347"/>')


def logo_svg(cls="logo-mark", gid="lg"):
    return f'<svg class="{cls}" viewBox="0 0 64 64" aria-hidden="true">{logo_mark_inner(gid)}</svg>'


def favicon_svg():
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{logo_mark_inner("fg")}</svg>'


def maskable_svg():
    # full-bleed square with safe-zone padding for Android adaptive icons
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>' + GRAD % "mg" + '</defs>'
            '<rect width="64" height="64" fill="url(#mg)"/><g transform="translate(10 10) scale(.69)">'
            '<path d="M8 26h9M5 33h12M9 40h8" stroke="#fff" stroke-opacity=".75" stroke-width="3" stroke-linecap="round"/>'
            '<path d="M21 24 38 17l17 7v18L38 49 21 42z" fill="#fff"/><path d="M21 24l17 7 17-7" fill="none" stroke="#ff3d81" stroke-width="2.4" stroke-linejoin="round"/>'
            '<path d="M38 31v18" stroke="#ff3d81" stroke-width="2.4"/><path d="M29.5 20.6 46.5 27.6v6l-17-7z" fill="#ffb347"/></g></svg>')


def og_svg(name, tagline):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4e6"/><stop offset=".5" stop-color="#ffe3f0"/><stop offset="1" stop-color="#e6e2ff"/></linearGradient>
{GRAD % "og"}</defs>
<rect width="1200" height="630" fill="url(#bg)"/>
<circle cx="1040" cy="120" r="150" fill="#ffb347" opacity=".35"/><circle cx="160" cy="560" r="170" fill="#6c4dff" opacity=".18"/><circle cx="900" cy="560" r="110" fill="#ff3d81" opacity=".18"/>
<g transform="translate(80 150) scale(3.4)">{logo_mark_inner("og2")}</g>
<text x="80" y="450" font-family="Arial, Helvetica, sans-serif" font-size="78" font-weight="800" fill="#1b1f3b">{name}</text>
<text x="80" y="515" font-family="Arial, Helvetica, sans-serif" font-size="38" font-weight="600" fill="#5a5f86">{tagline}</text>
<g transform="translate(700 230)"><rect x="0" y="60" width="330" height="150" rx="18" fill="#6c4dff"/><path d="M330 100h80l70 70v40H330z" fill="#ff3d81"/><circle cx="90" cy="230" r="38" fill="#1b1f3b"/><circle cx="90" cy="230" r="15" fill="#fff"/><circle cx="400" cy="230" r="38" fill="#1b1f3b"/><circle cx="400" cy="230" r="15" fill="#fff"/><path d="M30 105h200M30 140h140" stroke="#fff" stroke-opacity=".75" stroke-width="14" stroke-linecap="round"/></g>
</svg>'''


# ---------------------------------------------------------------- hero scene (animated, decorative)
def hero_scene():
    return '''<svg class="scene" viewBox="0 0 560 460" role="img" aria-label="Illustration of a courier van, aeroplane and parcels delivering across India">
<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9ecff"/><stop offset="1" stop-color="#fff2e2"/></linearGradient>
<linearGradient id="vn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c4dff"/><stop offset="1" stop-color="#a14dff"/></linearGradient></defs>
<circle class="sun" cx="440" cy="110" r="62" fill="#ffd166"/><circle cx="440" cy="110" r="84" fill="#ffd166" opacity=".25" class="halo"/>
<g class="cloud c1"><ellipse cx="90" cy="90" rx="46" ry="18" fill="#fff"/><ellipse cx="120" cy="78" rx="30" ry="18" fill="#fff"/><ellipse cx="66" cy="80" rx="24" ry="14" fill="#fff"/></g>
<g class="cloud c2"><ellipse cx="330" cy="60" rx="38" ry="14" fill="#fff"/><ellipse cx="352" cy="50" rx="24" ry="14" fill="#fff"/></g>
<g class="planefly"><path d="M-60 24h40M-44 34h28" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".9"/>
<path d="M0 30 36 24 58 -6h12L62 24l26-2c10 0 14 9 2 12l-28 4 12 30H64L36 36 0 38z" fill="#ff3d81" transform="translate(0 20)"/></g>
<g class="skyline" opacity=".95"><rect x="30" y="250" width="46" height="120" rx="4" fill="#cfd6ff"/><rect x="84" y="210" width="40" height="160" rx="4" fill="#bcc6ff"/><rect x="132" y="270" width="56" height="100" rx="4" fill="#d9defd"/><rect x="380" y="240" width="50" height="130" rx="4" fill="#cfd6ff"/><rect x="438" y="200" width="44" height="170" rx="4" fill="#bcc6ff"/><rect x="490" y="262" width="50" height="108" rx="4" fill="#d9defd"/>
<g fill="#fff" opacity=".8"><rect x="42" y="264" width="8" height="8"/><rect x="58" y="264" width="8" height="8"/><rect x="42" y="288" width="8" height="8"/><rect x="95" y="226" width="8" height="8"/><rect x="109" y="226" width="8" height="8"/><rect x="95" y="252" width="8" height="8"/><rect x="450" y="216" width="8" height="8"/><rect x="466" y="216" width="8" height="8"/><rect x="450" y="244" width="8" height="8"/><rect x="392" y="256" width="8" height="8"/><rect x="408" y="256" width="8" height="8"/></g></g>
<rect x="0" y="368" width="560" height="92" fill="#3a3f66"/><rect x="0" y="364" width="560" height="8" fill="#5b608c"/>
<path class="road" d="M0 414h560" stroke="#fff" stroke-width="5" stroke-dasharray="30 24" opacity=".85"/>
<g class="van"><g class="bump"><rect x="150" y="296" width="190" height="86" rx="14" fill="url(#vn)"/><path d="M340 322h48l36 36v24H340z" fill="#ff3d81"/><path d="M352 330h30l22 24h-52z" fill="#d9ecff"/>
<rect x="168" y="314" width="110" height="14" rx="7" fill="#fff" opacity=".85"/><rect x="168" y="338" width="70" height="12" rx="6" fill="#fff" opacity=".6"/><circle cx="296" cy="334" r="14" fill="#ffd166"/><path d="M290 334l5 5 10-11" stroke="#6c4dff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<g class="wheel" style="transform-origin:206px 386px"><circle cx="206" cy="386" r="22" fill="#1b1f3b"/><circle cx="206" cy="386" r="9" fill="#fff"/><path d="M206 366v40M186 386h40" stroke="#fff" stroke-width="3"/></g>
<g class="wheel" style="transform-origin:376px 386px"><circle cx="376" cy="386" r="22" fill="#1b1f3b"/><circle cx="376" cy="386" r="9" fill="#fff"/><path d="M376 366v40M356 386h40" stroke="#fff" stroke-width="3"/></g></g>
<path class="sp" d="M70 330h50M50 350h56M82 370h38" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".8"/></g>
<g class="parcel p1"><rect x="40" y="318" width="44" height="40" rx="5" fill="#ffb347"/><path d="M62 318v40" stroke="#fff" stroke-width="5"/></g>
<g class="parcel p2"><rect x="490" y="330" width="38" height="34" rx="5" fill="#00c2a8"/><path d="M509 330v34" stroke="#fff" stroke-width="5"/></g>
<g class="pinhero"><path d="M470 60a20 20 0 0 0-20 20c0 16 20 36 20 36s20-20 20-36a20 20 0 0 0-20-20z" fill="#ff3d81"/><circle cx="470" cy="80" r="7" fill="#fff"/></g>
</svg>'''
