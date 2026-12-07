# Generates the system-architecture SVG for the deck and README (deck/architecture.svg).
# Hand-placed so every arrow is orthogonal or a short diagonal and no two arrows cross.
W, H = 1400, 660
C = [560, 725, 890, 1055]          # service columns (x), width 130
BW = 130
RA, RB, RC = 152, 290, 455          # rows: services, stores, services
out = []
add = out.append

def box(x, y, w, h, title, lines=(), kind="code"):
    fill, stroke = {
        "code": ("url(#gCode)", "rgba(255,255,255,.22)"),
        "ai": ("url(#gAi)", "#f2622e"),
        "people": ("url(#gPeople)", "#d6336c"),
        "ext": ("#121214", "rgba(255,255,255,.28)"),
    }[kind]
    dash = ' stroke-dasharray="5 4"' if kind == "ext" else ""
    add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="12" fill="{fill}" stroke="{stroke}" stroke-width="1.3"{dash}/>')
    add(f'<text x="{x+12}" y="{y+25}" class="at">{title}</text>')
    for i, l in enumerate(lines):
        add(f'<text x="{x+12}" y="{y+43+i*15}" class="as">{l}</text>')

def store(x, y, w, h, title, lines=()):
    ry = 9
    add(f'<path d="M{x},{y+ry} a{w/2},{ry} 0 0,0 {w},0 v{h-2*ry} a{w/2},{ry} 0 0,1 {-w},0 z" fill="url(#gStore)" stroke="#ffb347" stroke-opacity=".55" stroke-width="1.3"/>')
    add(f'<ellipse cx="{x+w/2}" cy="{y+ry}" rx="{w/2}" ry="{ry}" fill="#2a2a2f" stroke="#ffb347" stroke-opacity=".55" stroke-width="1.3"/>')
    add(f'<text x="{x+12}" y="{y+40}" class="at">{title}</text>')
    for i, l in enumerate(lines):
        add(f'<text x="{x+12}" y="{y+57+i*15}" class="as">{l}</text>')

def arrow(d, label=None, lx=0, ly=0, anchor="start", kind="code", both=False):
    col = {"code": "#9a9aa3", "ai": "#f2622e", "people": "#d6336c", "ext": "#ffb347"}[kind]
    mk = {"code": "aC", "ai": "aA", "people": "aP", "ext": "aE"}[kind]
    dash = ' stroke-dasharray="6 5"' if kind == "ext" else ""
    start = f' marker-start="url(#{mk}s)"' if both else ""
    add(f'<path d="{d}" fill="none" stroke="{col}" stroke-width="1.6"{dash} marker-end="url(#{mk})"{start}/>')
    if label:
        add(f'<text x="{lx}" y="{ly}" class="al" text-anchor="{anchor}">{label}</text>')

def person(cx, cy, name, role):
    add(f'<circle cx="{cx}" cy="{cy}" r="13" fill="#2a1420" stroke="#d6336c" stroke-width="1.5"/>')
    add(f'<path d="M{cx-22},{cy+44} q0,-27 22,-27 q22,0 22,27 z" fill="#2a1420" stroke="#d6336c" stroke-width="1.5"/>')
    add(f'<text x="{cx}" y="{cy+64}" class="at" text-anchor="middle">{name}</text>')
    add(f'<text x="{cx}" y="{cy+80}" class="as" text-anchor="middle">{role}</text>')

add(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" font-family="InterS, Inter, system-ui, sans-serif">')
add('''<defs>
  <linearGradient id="gCode" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#202024"/><stop offset="1" stop-color="#141416"/></linearGradient>
  <linearGradient id="gAi" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d2012"/><stop offset="1" stop-color="#1d130e"/></linearGradient>
  <linearGradient id="gPeople" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2d1522"/><stop offset="1" stop-color="#170e13"/></linearGradient>
  <linearGradient id="gStore" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26262b"/><stop offset="1" stop-color="#161618"/></linearGradient>''')
for mk, col in [("aC", "#9a9aa3"), ("aA", "#f2622e"), ("aP", "#d6336c"), ("aE", "#ffb347")]:
    add(f'<marker id="{mk}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{col}"/></marker>')
    add(f'<marker id="{mk}s" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M10,0 L0,5 L10,10 z" fill="{col}"/></marker>')
add('''</defs>
<style>
  .at { font-size:15px; font-weight:500; fill:#fafafa; }
  .as { font-size:12px; fill:#a1a1aa; }
  .al { font-size:12px; fill:#c9c9cf; }
  .az { font-size:13px; fill:#8a8a92; font-weight:500; letter-spacing:.2px; }
</style>''')

# boundaries
add('<rect x="150" y="2" width="1075" height="618" rx="20" fill="rgba(242,98,46,.025)" stroke="#f2622e" stroke-opacity=".45" stroke-width="1.4" stroke-dasharray="8 6"/>')
add('<text x="168" y="26" class="az" fill="#f2a06b">AU Bank · its own AWS account · nothing below leaves it</text>')
add('<rect x="370" y="115" width="835" height="485" rx="16" fill="rgba(255,255,255,.018)" stroke="rgba(255,255,255,.16)" stroke-width="1.2"/>')
add('<text x="540" y="138" class="az">Gatekeeper app server · Next.js</text>')

# people + UI
person(60, 215, "Maker", "DCM analyst")
person(60, 360, "Checker", "Head of DCM")
box(175, 230, 160, 160, "Reviewer UI", ["Next.js, in the browser", "exceptions · facts", "policy · approval", "RHP page viewer"])
arrow("M90,262 L173,288", "clears flags", 122, 250, "middle", "people")
arrow("M90,404 L173,356", "approves", 145, 410, "middle", "people")

# workflow column
add('<rect x="390" y="150" width="130" height="435" rx="12" fill="url(#gCode)" stroke="rgba(255,255,255,.22)" stroke-width="1.3"/>')
add('<text x="402" y="175" class="at">Mastra · W25</text><text x="402" y="192" class="as">workflow · API</text>')
stages = [("Ingest", 0), ("Extract", 0), ("Fill gaps", 0), ("Analyse", 0), ("Maker review", 1), ("Notify checker", 0), ("Checker signs", 1), ("Publish", 0)]
for i, (n, p) in enumerate(stages):
    y = 206 + i * 46
    add(f'<rect x="400" y="{y}" width="110" height="34" rx="8" fill="{"#2a1420" if p else "#1b1b1f"}" stroke="{"#d6336c" if p else "rgba(255,255,255,.1)"}"/>')
    add(f'<circle cx="414" cy="{y+17}" r="4" fill="{"#d6336c" if p else "#ffb347"}"/>')
    add(f'<text x="424" y="{y+21}" class="as" fill="#e4e4e7" style="fill:#e4e4e7">{n}</text>')
arrow("M335,310 L388,310", "HTTPS", 361, 302, "middle")

# row A: pipeline
box(C[0], RA, BW, 72, "Ingest + OCR", ["pdf-parse · MuPDF", "Tesseract, local"])
box(C[1], RA, BW, 72, "Extraction", ["48 of 554 pages", "budget cap per call"], "ai")
box(C[2], RA, BW, 72, "Citation check", ["sentence on page?", "value in sentence?"])
box(C[3], RA, BW, 72, "Policy + ratios", ["7 checks · limits", "risk checklist"])
arrow(f"M520,188 L{C[0]-2},188")
for a, b in [(0, 1), (1, 2), (2, 3)]:
    arrow(f"M{C[a]+BW},188 L{C[b]-2},188", kind="ai" if a == 0 else "code")

# AI services above the server
box(720, 30, 140, 62, "Claude · Bedrock", ["in AU's AWS region"], "ai")
box(1055, 30, 140, 62, "Langfuse · W23", ["traces · cost · scores"])
arrow("M775,150 L775,94", "public RHP pages", 768, 109, "end", "ai")
arrow("M810,94 L810,150", "value · page · quote", 818, 109, "start", "ai")
arrow("M860,61 L1053,61", "every call traced (self-hosted)", 957, 53, "middle")

# row B: stores
store(C[0], RB, BW, 86, "Documents", ["RHP · snapshots", "SHA-256"])
store(C[1], RB, BW, 86, "Audit log", ["hash chain", "append-only"])
store(C[2], RB, BW, 86, "Case store", ["facts · exceptions", "approval"])
store(C[3], RB, BW, 86, "Policy + limits", ["Investment Policy", "exposure book"])
arrow(f"M{C[0]+65},224 L{C[0]+65},288", "pages, hash", C[0]+73, 262)
arrow(f"M{C[2]+65},224 L{C[2]+65},288", "facts + flags", C[2]+73, 262)
arrow(f"M{C[3]+65},290 L{C[3]+65},226", "rules", C[3]+73, 262)

# row C: services
box(C[0], RC, BW, 72, "Gap-fill agent", ["snapshot inbox first", "same quote check"])
box(C[1], RC, BW, 72, "Source viewer", ["page image +", "highlight boxes"])
box(C[2], RC, BW, 72, "Maker–checker", ["four-eyes gate", "self-approval: 422"], "people")
box(C[3], RC, BW, 72, "Exports", ["Excel · Word", "exception report"])
arrow(f"M{C[0]+65},{RC} L{C[0]+65},378", "dated snapshots", C[0]+58, 425, "end")
arrow(f"M{C[0]+BW-2},372 L{C[1]+20},{RC-2}", "page image", C[1]-20, 444, "end")
arrow(f"M{C[2]+65},{RC} L{C[2]+65},378", "clear · approve", C[2]+73, 425, kind="people", both=True)
arrow(f"M{C[2]+8},{RC} L{C[1]+BW-8},378", "every action", C[1]+BW-12, 398, "end")
arrow(f"M{C[2]+BW-6},372 L{C[3]+22},{RC-2}", "approved case", C[3]+30, 418)

# external, optional services
add('<rect x="1248" y="420" width="150" height="190" rx="14" fill="none" stroke="#ffb347" stroke-opacity=".5" stroke-dasharray="5 5"/>')
add('<text x="1260" y="442" class="az" style="fill:#ffc27a">Live web · off unless</text><text x="1260" y="458" class="az" style="fill:#ffc27a">the bank allows it</text>')
box(1260, 472, 126, 56, "Exa · S21", ["approved domains"], "ext")
box(1260, 540, 126, 56, "Firecrawl · S22", ["dated snapshot"], "ext")
arrow(f"M{C[0]+65},527 L{C[0]+65},572 L1246,572", "search + fetch, only if authorised", 900, 564, "middle", "ext")

box(4, 22, 140, 58, "Deepgram · W16", ["dictation"], "ext")
arrow("M255,230 L255,51 L146,51", "voice → text", 200, 43, "middle", "ext")
box(4, 545, 140, 58, "Resend · W23", ["email"], "ext")
arrow("M390,568 L146,568", "ready to approve", 262, 560, "middle", "ext")
arrow("M60,545 L60,462", "email", 68, 510, "start", "ext")

# legend
lx = 160
for kind, label in [("code", "code, no AI"), ("ai", "AI"), ("people", "a person acts"), ("ext", "optional outside API")]:
    stroke = {"code": "rgba(255,255,255,.35)", "ai": "#f2622e", "people": "#d6336c", "ext": "#ffb347"}[kind]
    dash = ' stroke-dasharray="4 3"' if kind == "ext" else ""
    add(f'<rect x="{lx}" y="636" width="18" height="14" rx="4" fill="none" stroke="{stroke}" stroke-width="1.5"{dash}/><text x="{lx+26}" y="648" class="as">{label}</text>')
    lx += 160
add(f'<ellipse cx="{lx+9}" cy="640" rx="9" ry="3.5" fill="none" stroke="#ffb347" stroke-opacity=".7"/><path d="M{lx},640 v9 a9,3.5 0 0,0 18,0 v-9" fill="none" stroke="#ffb347" stroke-opacity=".7"/><text x="{lx+26}" y="648" class="as">data store</text>')
add("</svg>")

open(__file__.replace("arch_svg.py", "architecture.svg"), "w", encoding="utf8").write("\n".join(out))
print("ok")
