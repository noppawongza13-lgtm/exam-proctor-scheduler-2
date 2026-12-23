import re
from pathlib import Path

files = [
    "src/utils/prng.js",
    "src/utils/thai-date.js",
    "src/data/settings.js",
    "src/data/branding.js",
    "src/data/models.js",
    "src/data/seed.js",
    "src/data/csv-io.js",
    "src/data/blueprint-base64.js",
    "src/rules/hard-constraints.js",
    "src/rules/soft-constraints.js",
    "src/rules/validator.js",
    "src/rules/feasibility.js",
    "src/solver/scorer.js",
    "src/solver/explain.js",
    "src/solver/greedy-solver.js",
    "src/solver/min-proctor-calc.js",
    "src/ui/icons.js",
    "src/io/excel-export.js",
    "src/io/pdf-export.js",
    "src/config/org-units.js",
    "src/features/examinees.js",
    "src/store/state.js",
    "tests/run-tests.js",
    "src/agent/proctor-agent.js",
    "src/ui/building-floor-plan.js",
    "src/ui/kpi-modals.js",
    "src/ui/visitor-portal.js",
    "src/features/pull-staff-modal.js",
    "src/features/login-modal.js",
    "src/ui/views/profile-views.js",
    "src/ui/views/dashboard-views.js",
    "src/ui/views/scheduler-views.js",
    "src/ui/views/proctors-views.js",
    "src/ui/views/rooms-views.js",
    "src/ui/views/master-data-views.js",
    "src/ui/views/tools-and-settings-views.js",
    "src/ui/views/modals-render.js",
    "src/ui/views/events-core-rooms.js",
    "src/ui/views/events-scheduler-proctors.js",
    "src/ui/views/events-modals-profile.js",
    "src/ui/app-view.js",
    "src/main.js"
]

combined_parts = []
for fpath in files:
    content = Path(fpath).read_text(encoding="utf-8")
    
    # 1. Strip import statements
    clean = re.sub(r'(?s)import\s*(\{[^}]*\}|[\w$*]+(?:\s*,\s*\{[^}]*\})?)\s*from\s*[\'"`][^\'"`]*[\'"`]\s*;?', '', content)
    clean = re.sub(r'(?m)^import\s+.*?;?\s*$', '', clean)
    
    # 2. Strip export statements
    clean = re.sub(r'(?s)export\s*\{[^}]*\}\s*(?:from\s*[\'"`][^\'"`]*[\'"`])?\s*;?', '', clean)
    clean = re.sub(r'(?m)^export\s+default\s+', '', clean)
    clean = re.sub(r'(?m)^export\s+(async\s+function|function|class|const|let|var)\s+', r'\1 ', clean)
    clean = re.sub(r'(?m)^export\s+', '', clean)
    
    combined_parts.append(f"\n// === Module: {fpath} ===\n{clean}\n")

combined_js = "".join(combined_parts)
Path("bundle.js").write_text(combined_js, encoding="utf-8")
if Path("public").exists():
    Path("public/bundle.js").write_text(combined_js, encoding="utf-8")

# Check remaining imports
remaining = re.findall(r'import\s+.*', combined_js)
if remaining:
    print("WARNING: Remaining imports:", remaining)
else:
    print("SUCCESS: Zero imports remain in bundle.js!")

# CSS Bundling: Assemble modular CSS files in exact cascade order + examinees.css
css_modules = [
    "src/styles/modules/01-tokens-and-base.css",
    "src/styles/modules/02-components-and-tables.css",
    "src/styles/modules/03-scheduler-and-dnd.css",
    "src/styles/modules/04-visitor-and-public.css",
    "src/styles/modules/05-mobile-base-and-proctors.css",
    "src/styles/modules/06-settings-staff-and-board.css",
    "src/styles/modules/07-teacher-portal.css",
    "src/styles/modules/08-mobile-polish-and-seating-pdf.css",
]
if all(Path(m).exists() for m in css_modules):
    css_main_clean = "".join(Path(m).read_text(encoding="utf-8") for m in css_modules)
else:
    css_main = Path("src/styles/app.css").read_text(encoding="utf-8")
    if "/* === Module: src/features/examinees.css === */" in css_main:
        css_main = css_main.split("/* === Module: src/features/examinees.css === */")[0]
    css_main_clean = re.sub(r"@import\s+['\"].*?examinees\.css['\"];\s*", "", css_main)
css_examinees = Path("src/features/examinees.css").read_text(encoding="utf-8")
full_css = css_main_clean.rstrip() + "\n\n/* === Module: src/features/examinees.css === */\n" + css_examinees + "\n"

Path("src/styles/app.css").write_text(full_css, encoding="utf-8")
if Path("public/styles").exists():
    Path("public/styles/app.css").write_text(full_css, encoding="utf-8")
if Path("public/features").exists():
    Path("public/features/examinees.css").write_text(css_examinees, encoding="utf-8")

# 1. Clean, concise, modular index.html with instant BRU Purple & Gold Shimmer Splash Loader
clean_html = """<!DOCTYPE html>
<html lang="th" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="ระบบบริหารจัดการศูนย์สอบ ETMS มหาวิทยาลัยราชภัฏบุรีรัมย์ จัดตารางผู้คุมสอบอัตโนมัติ ตรวจสอบที่นั่งสอบและผังห้องสอบ">
  <title>ระบบบริหารจัดการศูนย์สอบ ETMS — มหาวิทยาลัยราชภัฏบุรีรัมย์</title>
  <link rel="icon" type="image/png" href="favicon.png?v=3">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Sarabun:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="src/styles/app.css?v=6.3">
  <style>
    #etms-boot-splash {
      position: fixed;
      inset: 0;
      z-index: 999999;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      text-align: center;
      font-family: 'Sarabun', 'Inter', sans-serif;
      background:
        radial-gradient(circle at 50% 36%, rgba(229, 168, 35, 0.16) 0%, rgba(229, 168, 35, 0) 56%),
        linear-gradient(145deg, #1E0E2E 0%, #3B1F54 52%, #261239 100%);
      color: #FFFFFF;
      opacity: 1;
      transition: opacity 0.36s ease, transform 0.36s ease;
    }
    #etms-boot-splash.is-hidden {
      opacity: 0;
      transform: scale(1.015);
      pointer-events: none;
    }
    .etms-splash-emblem {
      position: relative;
      width: 92px;
      height: 92px;
      border-radius: 22px;
      background: rgba(255, 255, 255, 0.08);
      border: 1.5px solid rgba(229, 168, 35, 0.48);
      box-shadow: 0 18px 44px rgba(10, 3, 18, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.16);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      margin-bottom: 20px;
      animation: etmsSplashReveal 0.45s cubic-bezier(0.16, 1, 0.3, 1) both;
    }
    .etms-splash-emblem img {
      width: 66px;
      height: 66px;
      object-fit: contain;
      position: relative;
      z-index: 1;
      filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.3));
    }
    .etms-splash-emblem::after {
      content: "";
      position: absolute;
      inset: -40%;
      z-index: 2;
      background: linear-gradient(
        112deg,
        rgba(253, 224, 71, 0) 28%,
        rgba(253, 224, 71, 0.36) 49%,
        rgba(255, 255, 255, 0.52) 52%,
        rgba(253, 224, 71, 0) 72%
      );
      transform: translateX(-115%);
      animation: etmsGoldShimmer 2.0s cubic-bezier(0.4, 0, 0.2, 1) infinite;
    }
    .etms-splash-uni {
      font-size: 13px;
      font-weight: 600;
      color: #FDE68A;
      letter-spacing: 0.04em;
      margin-bottom: 4px;
      animation: etmsSplashReveal 0.5s 0.05s cubic-bezier(0.16, 1, 0.3, 1) both;
    }
    .etms-splash-title {
      font-size: 20px;
      font-weight: 800;
      color: #FFFFFF;
      letter-spacing: -0.01em;
      margin: 0 0 18px 0;
      line-height: 1.3;
      animation: etmsSplashReveal 0.5s 0.1s cubic-bezier(0.16, 1, 0.3, 1) both;
    }
    .etms-splash-bar-track {
      width: 196px;
      height: 3px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.14);
      overflow: hidden;
      position: relative;
      margin-bottom: 12px;
      animation: etmsSplashReveal 0.5s 0.14s cubic-bezier(0.16, 1, 0.3, 1) both;
    }
    .etms-splash-bar-fill {
      position: absolute;
      top: 0;
      bottom: 0;
      left: -45%;
      width: 48%;
      border-radius: 999px;
      background: linear-gradient(90deg, rgba(229, 168, 35, 0.2) 0%, #FDE047 50%, #E5A823 100%);
      box-shadow: 0 0 10px rgba(253, 224, 71, 0.55);
      animation: etmsBarGlide 1.35s ease-in-out infinite;
    }
    .etms-splash-sub {
      font-size: 12.5px;
      color: rgba(255, 255, 255, 0.72);
      letter-spacing: 0.01em;
      animation: etmsSplashReveal 0.5s 0.18s cubic-bezier(0.16, 1, 0.3, 1) both;
    }
    @keyframes etmsGoldShimmer {
      0% { transform: translateX(-115%); }
      55%, 100% { transform: translateX(125%); }
    }
    @keyframes etmsBarGlide {
      0% { left: -48%; }
      100% { left: 105%; }
    }
    @keyframes etmsSplashReveal {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    @media (max-width: 480px) {
      .etms-splash-emblem { width: 82px; height: 82px; border-radius: 20px; margin-bottom: 16px; }
      .etms-splash-emblem img { width: 58px; height: 58px; }
      .etms-splash-title { font-size: 17.5px; }
      .etms-splash-bar-track { width: 170px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .etms-splash-emblem::after, .etms-splash-bar-fill { animation: none; }
      .etms-splash-bar-fill { left: 26%; }
    }
  </style>
  <script>
    window.__etmsBootStart = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    (function(){
      try {
        var t = localStorage.getItem('bru_ui_theme');
        if (t === 'dark' || (!t && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
          document.documentElement.setAttribute('data-theme', 'dark');
        } else if (t === 'light') {
          document.documentElement.setAttribute('data-theme', 'light');
        } else if (t === 'system') {
          var sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
          document.documentElement.setAttribute('data-theme', sysDark ? 'dark' : 'light');
        }
        var a = localStorage.getItem('bru_sidebar_animation');
        if (a === 'disabled' || (!a && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
          document.documentElement.setAttribute('data-sidebar-animation', 'disabled');
        }
      } catch(e){}
    })();
    window.setTimeout(function() {
      var sp = document.getElementById('etms-boot-splash');
      if (sp && !sp.classList.contains('is-hidden')) {
        sp.classList.add('is-hidden');
        window.setTimeout(function() { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 400);
      }
    }, 5000);
  </script>
</head>
<body>
  <div id="etms-boot-splash" role="status" aria-live="polite" aria-label="กำลังโหลดระบบบริหารจัดการศูนย์สอบ ETMS">
    <div class="etms-splash-emblem">
      <img src="src/assets/bru-logo-thumb.png" alt="ตรามหาวิทยาลัยราชภัฏบุรีรัมย์">
    </div>
    <div class="etms-splash-uni">มหาวิทยาลัยราชภัฏบุรีรัมย์</div>
    <h1 class="etms-splash-title">ระบบบริหารจัดการศูนย์สอบ ETMS</h1>
    <div class="etms-splash-bar-track" aria-hidden="true">
      <div class="etms-splash-bar-fill"></div>
    </div>
    <div class="etms-splash-sub">กำลังเตรียมข้อมูลศูนย์สอบ...</div>
  </div>
  <div id="app"></div>
  <script src="bundle.js?v=6.3"></script>
</body>
</html>
"""
Path("index.html").write_text(clean_html, encoding="utf-8")
if Path("public/index.html").exists():
    Path("public/index.html").write_text(clean_html, encoding="utf-8")
print(f"Generated clean index.html: {len(clean_html.splitlines())} lines, {Path('index.html').stat().st_size} bytes")


