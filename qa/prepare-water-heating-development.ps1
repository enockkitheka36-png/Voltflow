$ErrorActionPreference='Stop'
$workRoot=(Get-Location).Path
$taskRoot=Split-Path -Parent $workRoot
$stageRoot=Join-Path $taskRoot 'development-water-heating-20261105'
$buildRoot=Join-Path $workRoot 'qa\water-heating-catalyst-build'
$baselineRoot=Join-Path $taskRoot 'development-before-evidence-20261102'
$build=Get-Content -LiteralPath (Join-Path $buildRoot 'voltflow-build.json') -Raw | ConvertFrom-Json
$tests=Get-Content -LiteralPath (Join-Path $workRoot 'qa\regression-context.json') -Raw | ConvertFrom-Json
$preflight=Get-Content -LiteralPath (Join-Path $workRoot 'qa\predeployment-preflight-results.json') -Raw | ConvertFrom-Json
if ($build.configuredProvider -ne 'catalyst' -or $build.sourceFingerprint -ne $tests.sourceFingerprint -or $tests.failed -ne 0 -or -not $tests.sourceUnchanged -or -not $preflight.localSoftwareChecksPassed -or $preflight.sourceFingerprint -ne $build.sourceFingerprint) {throw 'Current matching tests, builds and preflight are required'}
if (Test-Path -LiteralPath $stageRoot) {throw 'Staging target already exists; inspect its manifest before replacing anything'}
$client=Join-Path $stageRoot 'client'
$function=Join-Path $stageRoot 'functions\voltflow-evidence-control'
New-Item -ItemType Directory -Path $client,$function -Force | Out-Null
Copy-Item -Path (Join-Path $buildRoot '*') -Destination $client -Recurse
Copy-Item -LiteralPath (Join-Path $buildRoot 'index.html') -Destination (Join-Path $client 'app.html')
Copy-Item -LiteralPath (Join-Path $baselineRoot 'client\index.html') -Destination (Join-Path $client 'index.html')
Copy-Item -LiteralPath (Join-Path $baselineRoot 'client\client-package.json') -Destination (Join-Path $client 'client-package.json')
$functionSource=Join-Path $workRoot 'catalyst-functions\voltflow-evidence-control'
Get-ChildItem -LiteralPath $functionSource -File | Copy-Item -Destination $function
Copy-Item -LiteralPath (Join-Path $functionSource 'node_modules') -Destination (Join-Path $function 'node_modules') -Recurse
Copy-Item -LiteralPath (Join-Path $baselineRoot '.catalystrc') -Destination (Join-Path $stageRoot '.catalystrc')
@{functions=@{source='functions';targets=@('voltflow-evidence-control')};client=@{source='client'}} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $stageRoot 'catalyst.json') -Encoding utf8
$config=Get-Content -LiteralPath (Join-Path $function 'catalyst-config.json') -Raw | ConvertFrom-Json
if ($config.deployment.stack -ne 'node22' -or $config.deployment.env_variables.PSObject.Properties.Name -contains 'VOLTFLOW_EVIDENCE_PROTOCOL') {throw 'Candidate must remain on Node 22 with the evidence protocol unset until live checks'}
$files=@(Get-ChildItem -LiteralPath $client -File -Recurse | ForEach-Object {@{path=[IO.Path]::GetRelativePath($stageRoot,$_.FullName);sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}})
$files+=@(Get-ChildItem -LiteralPath $function -File | ForEach-Object {@{path=[IO.Path]::GetRelativePath($stageRoot,$_.FullName);sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}})
@{preparedAt=[DateTime]::UtcNow.ToString('o');environment='Development';projectId='131106000000014024';sourceFingerprint=$build.sourceFingerprint;releaseApproval=$false;hostedDeployment='NOT_EXECUTED';functionRuntime='node22';evidenceProtocol='UNSET - maintenance until live configuration verified';manifestScope='Client files and function source/config/lock files; installed dependencies follow the pinned lockfile';files=$files} | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $stageRoot 'release-manifest.json') -Encoding utf8
'Staged current Development package: '+$build.sourceFingerprint
'Client files: '+@(Get-ChildItem -LiteralPath $client -File -Recurse).Count
'Function source/config files: '+@(Get-ChildItem -LiteralPath $function -File).Count
'No deployment executed'
