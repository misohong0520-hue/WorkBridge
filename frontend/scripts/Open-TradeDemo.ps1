# frontend/scripts/는 브라우저에서 거래를 시연하고 화면과 API를 검사하는 도구를 모은다.
# 이 스크립트는 거래 번호로 의뢰인·프리랜서 계정 한 쌍을 골라 Playwright 실행기에 전달한다.
# 번호는 1~10이며, Check를 지정하면 창을 띄우지 않고 검증만 수행한다.
param(
    [ValidateRange(1,10)][int]$Number = 1,
    [switch]$Check
)

$ErrorActionPreference = 'Stop'
# 스크립트 위치에서 상대 경로를 계산해 어느 폴더에서 실행해도 같은 로컬 계정 파일을 찾는다.
$store = Join-Path $PSScriptRoot '../../.local/wb-trades-20261228/test-accounts.clixml'
if (-not (Test-Path -LiteralPath $store -PathType Leaf)) {
    throw 'The encrypted WorkBridge demo accounts are missing on this computer.'
}

# 계정과 공고 식별자가 같은 두 자리 번호를 사용하므로 한 자리 입력에 0을 붙인다.
$pair = '{0:d2}' -f $Number
$mode = if ($Check) { 'check' } else { 'show' }
try {
    $credentials = @(Import-Clixml -LiteralPath $store)
    # Node 실행기가 배열 순서로 역할을 구분한다. 한 역할에 계정이 없거나 중복되면 전달을 중단한다.
    $selected = @(foreach ($role in @('client', 'freelancer')) {
        $email = "trade-$role-$pair@workbridge.test"
        $matchesForRole = @($credentials | Where-Object { $_.UserName -ceq $email })
        if ($matchesForRole.Count -ne 1) { throw 'Unexpected demo account selection.' }
        @{ email = $email; password = $matchesForRole[0].GetNetworkCredential().Password }
    })
    # 비밀번호가 명령줄 인수에 남지 않도록 JSON을 표준 입력으로 보낸다. 실행기 오류도 호출자에게 알린다.
    $selected | ConvertTo-Json -Compress | node (Join-Path $PSScriptRoot 'open-trade-demo.mjs') $pair $mode
    if ($LASTEXITCODE -ne 0) { throw 'WorkBridge demo failed.' }
} finally {
    # 정상 종료와 예외 모두에서 자격 증명을 담은 변수의 참조를 해제한다.
    $selected = $null
    $matchesForRole = $null
    $credentials = $null
}
