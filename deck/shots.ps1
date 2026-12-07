# Captures app screenshots for the deck: locked, source viewer, midway, open, approved. Resets the case after.
# Needs the dev server on :3100. Reviewer names and rationales are demo inputs; the promoter post-offer value is marked DEMO VALUE.
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
$out = "$PSScriptRoot\img"; New-Item -ItemType Directory -Force $out | Out-Null
$prof = "$env:TEMP\gatekeeper-edgeprof"
$u = 'http://localhost:3100/api/case'
function Post($b) { (Invoke-WebRequest $u -Method Post -Body ($b | ConvertTo-Json) -ContentType 'application/json' -UseBasicParsing -TimeoutSec 200).Content | ConvertFrom-Json }
function Shot($name, $h = 1000, $path = '/') {
  Start-Process -FilePath $edge -Wait -NoNewWindow -ArgumentList @('--headless=new','--disable-gpu','--hide-scrollbars',"--user-data-dir=$prof","--window-size=1440,$h",'--virtual-time-budget=20000',"--screenshot=$out\$name.png","http://localhost:3100$path")
  "$name -> $((Get-Item "$out\$name.png").Length) bytes"
}
Post @{action='reset'} | Out-Null
Shot 'locked'
Shot 'viewer' 1000 '/?view=top_customer_pct_fy_prior'
$R = 'Priya Sharma (maker)'
$steps = [ordered]@{
 'EXC-price_band_low'=@('665','RHP shows [●]; price band advertisement 12-Oct-2026: Rs 665 to Rs 700.')
 'EXC-price_band_high'=@('700','RHP shows [●]; price band advertisement 12-Oct-2026: Rs 665 to Rs 700.')
 'EXC-issue_type'=@('Offer for sale','Cover p.1 and p.89: fresh issue not applicable; entire offer is an OFS.')
 'EXC-fresh_issue_shares'=@('','Pure OFS per cover p.1, no fresh issue; not applicable.')
 'EXC-promoter_holding_post_pct'=@('18.57','DEMO VALUE: to be computed from the selling-shareholder table.')
 'EXC-auditor_qualifications'=@('None','p.445: auditors have not included any qualifications, reservations or emphasis of matter.')
 'EXC-objects_of_issue'=@('Listing benefits and offer for sale','p.139: objects are listing benefits and the offer for sale.')
}
$i = 0
foreach ($k in $steps.Keys) { $i++; Post @{action='resolve'; id=$k; reviewer=$R; value=$steps[$k][0]; rationale=$steps[$k][1]} | Out-Null; if ($i -eq 4) { Shot 'midway' } }
Shot 'open'
try { Post @{action='approve'; reviewer=$R; recommendation='Participate in the anchor book at the cap price up to Rs 40 crore.'} | Out-Null } catch { "maker approval refused (expected)" }
Post @{action='approve'; reviewer='Rahul Verma (checker, Head of DCM)'; recommendation='Participate in the anchor book at the cap price up to Rs 40 crore, subject to IC review of the Q1 FY27 loss and customer concentration.'} | Out-Null
Shot 'approved' 1000
Post @{action='reset'} | Out-Null
"reset done"
