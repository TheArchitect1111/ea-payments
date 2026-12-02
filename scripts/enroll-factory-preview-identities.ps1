$ErrorActionPreference = 'Stop'

function Read-ConfirmedPassword([string]$Tenant) {
    $first = Read-Host "Choose a password for Factory Preview tenant $Tenant (at least 16 characters)" -AsSecureString
    $second = Read-Host "Confirm the Factory Preview tenant $Tenant password" -AsSecureString
    $firstPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($first)
    $secondPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($second)
    try {
        $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($firstPointer)
        $confirmation = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secondPointer)
        if ($password.Length -lt 16 -or $password.Length -gt 128 -or $password -cne $confirmation -or $password -cne $password.Trim()) {
            throw 'Choose a matching password of 16–128 characters without leading or trailing whitespace.'
        }
        return $password
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($firstPointer)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secondPointer)
        $first.Dispose()
        $second.Dispose()
    }
}

$hashSource = @'
const { randomBytes, scryptSync } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { alpha, beta } = JSON.parse(readFileSync(0, 'utf8'));
if (alpha === beta) {
  console.error('Use different passwords for the two tenants.');
  process.exit(1);
}
function identity(email, password) {
  const salt = randomBytes(16).toString('hex');
  return { email, passwordHash: ['scrypt', salt, scryptSync(password, salt, 64).toString('hex')].join('$') };
}
process.stdout.write(JSON.stringify({
  alpha: identity('brickmail1@gmail.com', alpha),
  beta: identity('freedom@efficiencyarchitects.online', beta)
}));
'@

$savedOutputEncoding = $OutputEncoding
try {
    $OutputEncoding = [Text.UTF8Encoding]::new($false)
    $alphaPassword = Read-ConfirmedPassword Alpha
    $betaPassword = Read-ConfirmedPassword Beta
    $enc = @{ alpha = $alphaPassword; beta = $betaPassword } | ConvertTo-Json -Compress | node -e $hashSource
    if ($LASTEXITCODE -ne 0 -or -not $enc) { throw 'Preview identity password hashing failed.' }
    $enc | vercel env add EA_FACTORY_PREVIEW_IDENTITIES --project ea-payments --scope the-architects-projects-cc813778 --environment preview --git-branch ea/factory-preview-cert-20261202 --sensitive --yes
    if ($LASTEXITCODE -ne 0) { throw 'Preview identity configuration was not saved.' }
} finally {
    $OutputEncoding = $savedOutputEncoding
    Remove-Variable alphaPassword,betaPassword,enc -ErrorAction SilentlyContinue
}
