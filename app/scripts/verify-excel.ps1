param([Parameter(Mandatory)][string]$Folder)
# Windows QA for the seven Gatekeeper test exports only.
$ErrorActionPreference="Stop"
$dir=(Resolve-Path -LiteralPath $Folder).Path
$app=New-Object -ComObject Excel.Application
try{
 $app.Visible=$false
 $app.AutomationSecurity=3
 $app.DisplayAlerts=$false
 $app.EnableEvents=$false
 $app.AskToUpdateLinks=$false
 $report=foreach($name in @("Tonbo","Milestone","lens","wake","jsw","meesho","Veyora")){
  $book=$app.Workbooks.Open((Join-Path $dir "$name.xlsx"),0,$true)
  try{
   $app.CalculateFullRebuild()
   $table=$book.Worksheets.Item("Formula verification").UsedRange.Value2
   $n=$table.GetLength(0)
   for($i=4;$i -le $n;$i++){
    $sheet=$table[$i,1]
    $addr=$table[$i,2]
    $expected=$table[$i,3]
    $cell=$book.Worksheets.Item($sheet).Range($addr)
    $actual=$cell.Value2
    if(!$cell.HasFormula){throw "Missing formula $name $sheet $addr"}
    if($expected -is [double]){
     $ok=($actual -is [double]) -and ([Math]::Abs($actual-$expected) -le [Math]::Max(1e-9,[Math]::Abs($expected)*4e-15))
    }else{$ok=($actual -is [string]) -and ($actual -ceq $expected)}
    if(!$ok){throw "Mismatch $name $sheet $addr expected $expected got $actual"}
   }
   [PSCustomObject]@{Workbook=$name;Excel=$app.Version;Matched=$n-3;Total=$n-3}
  }finally{$book.Close($false)}
 }
 $report|Export-Csv -LiteralPath (Join-Path $dir "Excel-parity.csv") -NoTypeInformation
 $report
}finally{
 $app.Quit()
 [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($app)
}
