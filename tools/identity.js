'use strict';
// The ephemeral key never leaves the two local processes. No shell input from the peer.
const {spawnSync}=require('node:child_process');
const {X509Certificate,createPrivateKey}=require('node:crypto');
const path=require('node:path');
function identity(){
  const command=`
    $ErrorActionPreference='Stop'
    $key=[System.Security.Cryptography.ECDsaCng]::new(256)
    $name=[System.Security.Cryptography.X509Certificates.X500DistinguishedName]::new(('CN=sentinel.invalid, OU='+[guid]::NewGuid().ToString()))
    $req=[System.Security.Cryptography.X509Certificates.CertificateRequest]::new($name,$key,[System.Security.Cryptography.HashAlgorithmName]::SHA256)
    $san=[System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
    $san.AddDnsName('sentinel.invalid')
    $req.CertificateExtensions.Add($san.Build()) | Out-Null
    $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509SubjectKeyIdentifierExtension]::new($req.PublicKey,$false)) | Out-Null
    $req.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true,$true,0,$true)) | Out-Null
    $cert=$req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-20),[DateTimeOffset]::UtcNow.AddHours(1))
    try {
      [Console]::WriteLine([Convert]::ToBase64String($cert.RawData))
      $p=$key.ExportParameters($true)
      foreach($v in ($p.Q.X,$p.Q.Y,$p.D)){[Console]::WriteLine([Convert]::ToBase64String($v))}
    } finally {$cert.Dispose();$key.Dispose()}
  `;
  const r=spawnSync(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoLogo','-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:12000,maxBuffer:16384});
  if(r.status!==0)throw Error('Windows identity unavailable');
  const [der,x,y,d]=r.stdout.toString('ascii').trim().split(/\r?\n/);
  r.stdout.fill(0);
  const leaf=new X509Certificate(Buffer.from(der,'base64'));
  return {pem:leaf.toString(),pin:leaf.fingerprint256.replaceAll(':',''),key:createPrivateKey({key:{kty:'EC',crv:'P-256',x,y,d},format:'jwk'}).export({format:'pem',type:'pkcs8'}),
    until:leaf.validToDate.getTime()};
}
module.exports={identity};
