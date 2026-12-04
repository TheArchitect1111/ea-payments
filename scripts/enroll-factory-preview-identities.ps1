param([switch]$Reset)

$ErrorActionPreference = 'Stop'

function Read-ConfirmedPassword([string]$Tenant) {
    $first = Read-Host "Choose a password for Factory Preview tenant $Tenant (at least 16 characters)" -AsSecureString
    $second = Read-Host "Confirm the Factory Preview tenant $Tenant password" -AsSecureString
    $firstPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($first)
    $secondPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($second)
    try {
        $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($firstPointer)
        $confirmation = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secondPointer)
        if ($password.Length -lt 16 -or $password.Length -gt 128 -or
            -not [string]::Equals($password, $confirmation, [StringComparison]::Ordinal) -or
            -not [string]::Equals($password, $password.Trim(), [StringComparison]::Ordinal)) {
            throw 'Choose a matching password of 16 to 128 characters without leading or trailing whitespace.'
        }
        return $password
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($firstPointer)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secondPointer)
        $first.Dispose()
        $second.Dispose()
    }
}

$savedOutputEncoding = $OutputEncoding
try {
    $OutputEncoding = [Text.UTF8Encoding]::new($false)
    $alphaPassword = Read-ConfirmedPassword Alpha
    $betaPassword = Read-ConfirmedPassword Beta
    if ([string]::Equals($alphaPassword, $betaPassword, [StringComparison]::Ordinal)) {
        throw 'Use a different password for each tenant. No configuration was saved.'
    }
    $hashScript = Join-Path $PSScriptRoot 'hash-factory-preview-identities.mjs'
    $enc = @{ alpha = $alphaPassword; beta = $betaPassword } | ConvertTo-Json -Compress | node.exe $hashScript 2>$null
    if ($LASTEXITCODE -ne 0 -or -not $enc) { throw 'Preview identity password hashing failed.' }
    $operation = if ($Reset) { 'update' } else { 'add' }
    $enc | vercel env $operation EA_FACTORY_PREVIEW_IDENTITIES --project ea-payments --scope the-architects-projects-cc813778 --environment preview --git-branch ea/factory-preview-cert-20261202 --sensitive --yes
    if ($LASTEXITCODE -ne 0) { throw 'Preview identity configuration was not saved.' }
} finally {
    $OutputEncoding = $savedOutputEncoding
    Remove-Variable alphaPassword,betaPassword,enc -ErrorAction SilentlyContinue
}
