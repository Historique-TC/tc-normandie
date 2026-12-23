param(
  [string]$RootDir = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = 'Stop'
$utf8NoBom = [System.Text.UTF8Encoding]::new($false)

$BaseUrl = 'https://historique-tc.github.io/tc-normandie'
$SupabaseUrl = 'https://ovtldavqzacgjtjcjarv.supabase.co'
$SupabaseAnonKey = 'sb_publishable_VGkYNWrb6YOeGK3B0SydEw_AUViiYf9'

$VehiculesDir = Join-Path $RootDir 'vehicules'
$VehImgDir = Join-Path $RootDir 'assets\img\vehicules'
New-Item -ItemType Directory -Force -Path $VehiculesDir | Out-Null
New-Item -ItemType Directory -Force -Path $VehImgDir | Out-Null

function Remove-Diacritics([string]$Text) {
  if ([string]::IsNullOrWhiteSpace($Text)) { return '' }
  $norm = $Text.Normalize([System.Text.NormalizationForm]::FormD)
  $sb = [System.Text.StringBuilder]::new()
  foreach ($ch in $norm.ToCharArray()) {
    if ([System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch) -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
      [void]$sb.Append($ch)
    }
  }
  return $sb.ToString().Normalize([System.Text.NormalizationForm]::FormC)
}

function ConvertTo-Slug([string]$Text, [string]$Fallback = 'item') {
  $clean = (Remove-Diacritics $Text).ToLowerInvariant()
  $clean = [regex]::Replace($clean, '[^a-z0-9]+', '-')
  $clean = $clean.Trim('-')
  if ([string]::IsNullOrWhiteSpace($clean)) { return $Fallback }
  return $clean
}

function Get-NetworkShort([string]$Network) {
  $n = [string]$Network
  if ($n -match '(?i)twisto') { return 'Twisto' }
  if ($n -match '(?i)astuce') { return 'Astuce' }
  if ($n -match '(?i)\blia\b') { return 'LiA' }
  if ($n -match '(?i)nomad') { return 'Nomad Car' }
  if ([string]::IsNullOrWhiteSpace($n)) { return 'Twisto' }
  return $n.Trim()
}

function Get-NetworkSlug([string]$Network) {
  return ConvertTo-Slug (Get-NetworkShort $Network) 'reseau'
}

function Escape-Html([string]$Text) {
  if ($null -eq $Text) { return '' }
  return [System.Net.WebUtility]::HtmlEncode([string]$Text)
}

function Escape-Xml([string]$Text) {
  if ($null -eq $Text) { return '' }
  return [System.Security.SecurityElement]::Escape([string]$Text)
}

function Format-DateFr([string]$DateStr) {
  if ([string]::IsNullOrWhiteSpace($DateStr)) { return '-' }
  $s = $DateStr.Trim()
  if ($s -match '^(\d{4})-(\d{1,2})-(\d{1,2})') {
    return "{0:D2}/{1:D2}/{2}" -f [int]$Matches[3], [int]$Matches[2], $Matches[1]
  }
  if ($s -match '^(\d{4})-(\d{1,2})$') {
    return "{0:D2}/{1}" -f [int]$Matches[2], $Matches[1]
  }
  return $s
}

function Is-ActiveStatus([string]$Status) {
  if ([string]::IsNullOrWhiteSpace($Status)) { return $true }
  $s = $Status.Trim().ToLowerInvariant()
  return $s -in @('actuel', 'en service', 'en service actif')
}

function Format-StatusLabel([string]$Status) {
  if (Is-ActiveStatus $Status) { return 'En Service' }
  return $Status.Trim()
}

function Is-RealPhotoUrl([string]$Url) {
  if ([string]::IsNullOrWhiteSpace($Url)) { return $false }
  $u = $Url.Trim()
  if ($u -match 'no-photo-bus-tram\.jpg') { return $false }
  if ($u -match 'images\.unsplash\.com') { return $false }
  return $true
}

function Save-DataUriImage {
  param(
    [string]$DataUri,
    [string]$BasePathWithoutExt
  )
  if ($DataUri -match '^data:image/([a-zA-Z0-9+.-]+);base64,(.+)$') {
    $subtype = $Matches[1].ToLowerInvariant()
    $b64 = $Matches[2]
    $ext = switch ($subtype) {
      'jpeg' { 'jpg' }
      'jpg' { 'jpg' }
      'png' { 'png' }
      'webp' { 'webp' }
      'gif' { 'gif' }
      default { 'jpg' }
    }
    $outPath = "$BasePathWithoutExt.$ext"
    $bytes = [Convert]::FromBase64String($b64)
    [System.IO.File]::WriteAllBytes($outPath, $bytes)
    return [System.IO.Path]::GetFileName($outPath)
  }
  return $null
}

# 1. Load vehicles and gallery (Supabase first, JSON fallback)
$vehicles = $null
$galleryRows = @()

try {
  $headers = @{
    'apikey'        = $SupabaseAnonKey
    'Authorization' = "Bearer $SupabaseAnonKey"
  }
  Write-Host "Fetching vehicles from Supabase..."
  $vehicles = Invoke-RestMethod -Uri "$SupabaseUrl/rest/v1/vehicles?select=*&limit=5000" -Headers $headers -TimeoutSec 30
  Write-Host "Fetching gallery from Supabase..."
  $galleryRows = Invoke-RestMethod -Uri "$SupabaseUrl/rest/v1/gallery?select=*&limit=5000" -Headers $headers -TimeoutSec 30
} catch {
  Write-Warning "Supabase fetch failed ($($_.Exception.Message)). Falling back to local JSON."
}

if (-not $vehicles -or $vehicles.Count -eq 0) {
  $fleetJsonPath = Join-Path $RootDir 'data\fleet.json'
  $vehicles = Get-Content -Path $fleetJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
}
if (-not $galleryRows -or $galleryRows.Count -eq 0) {
  $galJsonPath = Join-Path $RootDir 'data\gallery.json'
  if (Test-Path $galJsonPath) {
    $galleryRows = Get-Content -Path $galJsonPath -Raw -Encoding UTF8 | ConvertFrom-Json
  }
}

Write-Host "Loaded $($vehicles.Count) vehicles and $($galleryRows.Count) gallery entries."

# 2. Compute deterministic slugs matching fleet.js
$sortedVehicles = $vehicles | Sort-Object @{Expression = { [string]$_.id }}
$usedSlugs = @{}
$vehicleRecords = @()

foreach ($v in $sortedVehicles) {
  $netSlug = Get-NetworkSlug $v.network
  $numSlug = ConvertTo-Slug ([string]$v.number) 'vehicule'
  $baseSlug = "$netSlug-$numSlug"
  if ($usedSlugs.ContainsKey($baseSlug)) {
    $idSlug = ConvertTo-Slug ([string]$v.id) 'id'
    $slug = "$baseSlug-$idSlug"
  } else {
    $slug = $baseSlug
  }
  $usedSlugs[$slug] = $true

  $modelSlug = ConvertTo-Slug ([string]$v.model) ''
  if ($modelSlug.Length -gt 32) { $modelSlug = $modelSlug.Substring(0, 32).Trim('-') }
  $imgBaseSlug = if ($modelSlug) { "$slug-$modelSlug" } else { $slug }

  $vehicleRecords += [pscustomobject]@{
    Vehicle     = $v
    Slug        = $slug
    ImgBaseSlug = $imgBaseSlug
    NetShort    = Get-NetworkShort $v.network
    NetSlug     = $netSlug
  }
}

# Re-sort nicely for directory & prev/next navigation (network, then numeric number)
$vehicleRecords = $vehicleRecords | Sort-Object `
  @{Expression = { $_.NetShort }}, `
  @{Expression = {
      $m = [regex]::Match([string]$_.Vehicle.number, '\d+')
      if ($m.Success) { [int]$m.Value } else { 999999 }
    }}, `
  @{Expression = { [string]$_.Vehicle.number }}

# Clean stale generated HTML & images so removed vehicles don't linger
Get-ChildItem -Path $VehiculesDir -Filter '*.html' -ErrorAction SilentlyContinue | Remove-Item -Force
Get-ChildItem -Path $VehImgDir -File -ErrorAction SilentlyContinue | Remove-Item -Force

# 3. Export real photos (non-Unsplash, non-placeholder) to assets/img/vehicules/
$shareFallbackImg = "$BaseUrl/assets/img/share-preview.jpg"
if (-not (Test-Path (Join-Path $RootDir 'assets\img\share-preview.jpg'))) {
  $shareFallbackImg = "$BaseUrl/assets/img/no-photo-bus-tram.jpg"
}

$totalExportedImages = 0
$vehicleMediaMap = @{}

foreach ($rec in $vehicleRecords) {
  $v = $rec.Vehicle
  $hist = @()
  if ($v.history -is [System.Collections.IEnumerable] -and -not ($v.history -is [string])) {
    $hist = @($v.history)
  }

  $rawPhotos = @()
  $seenRaw = @{}

  if (Is-RealPhotoUrl $v.photo) {
    $mainMeta = $hist | Where-Object { $_.type -eq 'photo_main_meta' } | Select-Object -First 1
    $seenRaw[$v.photo] = $true
    $rawPhotos += [pscustomobject]@{
      Raw    = [string]$v.photo
      Author = if ($v.photoAuthor) { [string]$v.photoAuthor } elseif ($mainMeta -and $mainMeta.author) { [string]$mainMeta.author } else { 'TC Normandie' }
      Date   = if ($mainMeta -and $mainMeta.date) { [string]$mainMeta.date } else { '' }
      Line   = if ($mainMeta -and $mainMeta.line) { [string]$mainMeta.line } else { '' }
      Info   = if ($mainMeta -and $mainMeta.info) { [string]$mainMeta.info } else { '' }
    }
  }

  if ($v.photos -is [System.Collections.IEnumerable] -and -not ($v.photos -is [string])) {
    foreach ($p in $v.photos) {
      $u = if ($p -is [string]) { $p } else { [string]$p.url }
      if ((Is-RealPhotoUrl $u) -and -not $seenRaw.ContainsKey($u)) {
        $seenRaw[$u] = $true
        $rawPhotos += [pscustomobject]@{
          Raw    = $u
          Author = if ($p.author) { [string]$p.author } else { 'Spotteur' }
          Date   = if ($p.date) { [string]$p.date } else { '' }
          Line   = if ($p.line) { [string]$p.line } else { '' }
          Info   = if ($p.info) { [string]$p.info } else { '' }
        }
      }
    }
  }

  foreach ($h in ($hist | Where-Object { $_.type -eq 'photo_gallery' })) {
    $u = [string]$h.url
    if ((Is-RealPhotoUrl $u) -and -not $seenRaw.ContainsKey($u)) {
      $seenRaw[$u] = $true
      $rawPhotos += [pscustomobject]@{
        Raw    = $u
        Author = if ($h.author) { [string]$h.author } else { 'Spotteur' }
        Date   = if ($h.date) { [string]$h.date } else { '' }
        Line   = if ($h.line) { [string]$h.line } else { '' }
        Info   = if ($h.info) { [string]$h.info } else { '' }
      }
    }
  }

  # Also check gallery table rows linked by id (photo-veh-{vehicleId}-*)
  $vehIdPrefix = "photo-veh-$($v.id)-"
  foreach ($g in ($galleryRows | Where-Object { ([string]$_.id).StartsWith($vehIdPrefix) })) {
    $u = [string]$g.url
    if ((Is-RealPhotoUrl $u) -and -not $seenRaw.ContainsKey($u)) {
      $seenRaw[$u] = $true
      $rawPhotos += [pscustomobject]@{
        Raw    = $u
        Author = if ($g.author) { [string]$g.author } else { 'Spotteur' }
        Date   = if ($g.date) { [string]$g.date } else { '' }
        Line   = ''
        Info   = ''
      }
    }
  }

  $exportedList = @()
  $idx = 0
  foreach ($item in $rawPhotos) {
    $idx++
    $suffix = if ($idx -eq 1) { '' } else { "-$idx" }
    if ($item.Raw -match '^data:image/') {
      $basePath = Join-Path $VehImgDir "$($rec.ImgBaseSlug)$suffix"
      $savedName = Save-DataUriImage -DataUri $item.Raw -BasePathWithoutExt $basePath
      if ($savedName) {
        $totalExportedImages++
        $exportedList += [pscustomobject]@{
          RelUrl = "../assets/img/vehicules/$savedName"
          AbsUrl = "$BaseUrl/assets/img/vehicules/$savedName"
          Author = $item.Author
          Date   = $item.Date
          Line   = $item.Line
          Info   = $item.Info
          IsReal = $true
        }
      }
    } elseif ($item.Raw -match '^https?://') {
      $exportedList += [pscustomobject]@{
        RelUrl = $item.Raw
        AbsUrl = $item.Raw
        Author = $item.Author
        Date   = $item.Date
        Line   = $item.Line
        Info   = $item.Info
        IsReal = $true
      }
    }
  }

  $vehicleMediaMap[$rec.Slug] = $exportedList
}

Write-Host "Exported $totalExportedImages real vehicle image files to assets/img/vehicules/."

# 4. Generate static HTML pages for each vehicle
$todayIso = (Get-Date).ToString('yyyy-MM-dd')

for ($i = 0; $i -lt $vehicleRecords.Count; $i++) {
  $rec = $vehicleRecords[$i]
  $v = $rec.Vehicle
  $slug = $rec.Slug
  $netShort = $rec.NetShort
  $netFull = if ($v.network) { [string]$v.network } else { $netShort }
  $num = [string]$v.number
  $model = if ($v.model) { [string]$v.model } else { 'Véhicule TC' }
  $brand = if ($v.brand) { [string]$v.brand } else { '' }
  $vType = if ($v.type) { [string]$v.type } else { 'Bus' }
  $kindLabel = if ($vType -match '(?i)tram') { 'Tramway' } elseif ($vType -match '(?i)car') { 'Autocar' } else { 'Bus' }
  $statusLabel = Format-StatusLabel $v.status
  $isActif = Is-ActiveStatus $v.status
  $svcDate = if ($v.serviceDate) { [string]$v.serviceDate } elseif ($v.inServiceDate) { [string]$v.inServiceDate } else { [string]$v.deliveryDate }
  $svcDateFr = Format-DateFr $svcDate
  $plate = if ($v.plate) { [string]$v.plate } elseif ($v.registration) { [string]$v.registration } else { '-' }
  $depot = if ($v.depot) { [string]$v.depot } else { '-' }
  $operator = if ($v.operator) { [string]$v.operator } else { '-' }
  $energy = if ($v.energy) { [string]$v.energy } else { '-' }
  $livery = if ($v.livery) { [string]$v.livery } else { '-' }
  $capacity = if ($v.capacity) { [string]$v.capacity } else { '-' }
  $length = if ($v.length) { [string]$v.length } else { '-' }
  $doors = if ($v.doors) { [string]$v.doors } else { '-' }
  $vin = if ($v.vin) { [string]$v.vin } elseif ($v.chassis) { [string]$v.chassis } else { '' }
  $notes = if ($v.notes) { [string]$v.notes } else { '' }

  $cityHint = if ($netShort -eq 'Twisto') { ' (Caen la mer)' } elseif ($netShort -eq 'Astuce') { ' (Rouen)' } elseif ($netShort -eq 'LiA') { ' (Le Havre)' } else { '' }

  $pageUrl = "$BaseUrl/vehicules/$slug.html"
  $media = $vehicleMediaMap[$slug]
  $hasRealPhoto = ($media -and $media.Count -gt 0)
  $primaryRelImg = if ($hasRealPhoto) { $media[0].RelUrl } elseif ($v.photo -and $v.photo -match '^https?://') { [string]$v.photo } else { '../assets/img/no-photo-bus-tram.jpg' }
  $ogImg = if ($hasRealPhoto) { $media[0].AbsUrl } else { $shareFallbackImg }

  $linesList = @()
  if ($v.lines -is [System.Collections.IEnumerable] -and -not ($v.lines -is [string])) {
    $linesList = @($v.lines | Where-Object { -not [string]::IsNullOrWhiteSpace([string]$_) })
  }
  $linesSummary = if ($linesList.Count -gt 0) { ($linesList -join ', ') } else { 'Parc polyvalent / non spécifié' }

  $titleText = "$kindLabel $netShort N° $num — $model$cityHint | TC Normandie"
  $descText = "$kindLabel $netShort N° $num ($model) sur le réseau $netFull : photo, immatriculation ($plate), mise en service ($svcDateFr), motorisation ($energy), dépôt ($depot) et affectations ($linesSummary)."
  $altText = "$kindLabel $netShort N° $num — $model$cityHint"

  # History events (exclude internal spec/meta records)
  $hist = @()
  if ($v.history -is [System.Collections.IEnumerable] -and -not ($v.history -is [string])) {
    $internalTypes = @('photo_gallery', 'photo_main_meta', 'engine_spec', 'gearbox_spec', 'battery_spec', 'vin_spec', 'alt_numbers', 'line_assignments_meta', 'reform_meta')
    $hist = @($v.history | Where-Object { $_ -and ($_.type -notin $internalTypes) -and $_.event })
  }

  # Prev / Next links
  $prevLinkHtml = ''
  if ($i -gt 0) {
    $prev = $vehicleRecords[$i - 1]
    $prevLinkHtml = "<a href=""$($prev.Slug).html"" class=""inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 text-xs font-bold transition"">← $(Escape-Html $prev.NetShort) N° $(Escape-Html $prev.Vehicle.number)</a>"
  }
  $nextLinkHtml = ''
  if ($i -lt ($vehicleRecords.Count - 1)) {
    $next = $vehicleRecords[$i + 1]
    $nextLinkHtml = "<a href=""$($next.Slug).html"" class=""inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-700 dark:text-slate-200 text-xs font-bold transition"">$(Escape-Html $next.NetShort) N° $(Escape-Html $next.Vehicle.number) →</a>"
  }

  # Schema.org JSON-LD
  $jsonLdObj = [ordered]@{
    '@context' = 'https://schema.org'
    '@graph'   = @(
      [ordered]@{
        '@type'           = 'BreadcrumbList'
        'itemListElement' = @(
          [ordered]@{ '@type' = 'ListItem'; 'position' = 1; 'name' = 'TC Normandie'; 'item' = "$BaseUrl/" }
          [ordered]@{ '@type' = 'ListItem'; 'position' = 2; 'name' = "Parc $netShort"; 'item' = "$BaseUrl/vehicules/" }
          [ordered]@{ '@type' = 'ListItem'; 'position' = 3; 'name' = "$kindLabel N° $num"; 'item' = $pageUrl }
        )
      },
      [ordered]@{
        '@type'       = 'Vehicle'
        'name'        = "$kindLabel $netShort N° $num — $model"
        'description' = $descText
        'url'         = $pageUrl
        'image'       = $ogImg
        'model'       = $model
        'fuelType'    = $energy
        'brand'       = [ordered]@{ '@type' = 'Brand'; 'name' = $(if ($brand) { $brand } else { $model.Split(' ')[0] }) }
        'additionalProperty' = @(
          [ordered]@{ '@type' = 'PropertyValue'; 'name' = 'Numéro de parc'; 'value' = $num }
          [ordered]@{ '@type' = 'PropertyValue'; 'name' = 'Réseau'; 'value' = $netFull }
          [ordered]@{ '@type' = 'PropertyValue'; 'name' = 'Statut'; 'value' = $statusLabel }
          [ordered]@{ '@type' = 'PropertyValue'; 'name' = 'Immatriculation'; 'value' = $plate }
          [ordered]@{ '@type' = 'PropertyValue'; 'name' = 'Dépôt'; 'value' = $depot }
        )
      }
    )
  }
  if ($vin) { $jsonLdObj['@graph'][1]['vehicleIdentificationNumber'] = $vin }
  if ($hasRealPhoto) {
    $jsonLdObj['@graph'] += [ordered]@{
      '@type'      = 'ImageObject'
      'contentUrl' = $media[0].AbsUrl
      'url'        = $media[0].AbsUrl
      'caption'    = $altText
      'creditText' = $media[0].Author
    }
  }
  $jsonLd = ($jsonLdObj | ConvertTo-Json -Depth 8 -Compress).Replace('</', '<\/')

  $galleryHtml = ''
  if ($hasRealPhoto -and $media.Count -gt 1) {
    $thumbs = @()
    for ($mIdx = 0; $mIdx -lt $media.Count; $mIdx++) {
      $mItem = $media[$mIdx]
      $thumbs += "<a href=""$($mItem.RelUrl)"" target=""_blank"" rel=""noopener"" class=""group block rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-900 aspect-video""><img src=""$($mItem.RelUrl)"" alt=""$(Escape-Html "$altText — photo $($mIdx + 1)")"" loading=""lazy"" class=""w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"" /></a>"
    }
    $galleryHtml = @"
    <section class="mt-6">
      <h2 class="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">Photothèque du véhicule ($($media.Count) photos)</h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        $($thumbs -join "`n        ")
      </div>
    </section>
"@
  }

  $linesBadgesHtml = if ($linesList.Count -gt 0) {
    ($linesList | ForEach-Object { "<span class=""px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold"">$(Escape-Html $_)</span>" }) -join ' '
  } else {
    '<span class="text-xs text-slate-400">Aucune ligne renseignée</span>'
  }

  $historyHtml = if ($hist.Count -gt 0) {
    $items = ($hist | ForEach-Object {
      "<li class=""flex items-start gap-3 text-sm""><span class=""px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono text-xs flex-shrink-0"">$(Escape-Html (Format-DateFr $_.date))</span><span class=""text-slate-700 dark:text-slate-200"">$(Escape-Html $_.event)</span></li>"
    }) -join "`n          "
    "<ul class=""space-y-2.5"">`n          $items`n        </ul>"
  } else {
    '<p class="text-xs text-slate-400">Aucun événement historique enregistré pour ce véhicule.</p>'
  }

  $statusBadgeCls = if ($isActif) { 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' } else { 'bg-red-500/20 text-red-300 border-red-400/40' }
  $photoCreditBadge = if ($hasRealPhoto -and $media[0].Author) {
    "<span class=""px-2.5 py-1 rounded-lg bg-black/65 backdrop-blur-md text-white text-xs font-semibold border border-white/15"">© $(Escape-Html $media[0].Author)</span>"
  } elseif (-not $hasRealPhoto) {
    "<span class=""px-2.5 py-1 rounded-lg bg-black/65 backdrop-blur-md text-amber-200 text-xs font-semibold border border-white/15"">Photo d'illustration</span>"
  } else { '' }

  $html = @"
<!DOCTYPE html>
<html lang="fr" class="scroll-smooth">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>$(Escape-Html $titleText)</title>
  <meta name="description" content="$(Escape-Html $descText)" />
  <meta name="keywords" content="$(Escape-Html "$kindLabel $netShort $num, $netShort $num, bus $num Caen, $model $netShort, état de parc $netShort, TC Normandie")" />
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
  <meta name="theme-color" content="#00875A" />
  <link rel="canonical" href="$pageUrl" />

  <!-- Open Graph / Discord / WhatsApp -->
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="TC Normandie" />
  <meta property="og:url" content="$pageUrl" />
  <meta property="og:title" content="$(Escape-Html $titleText)" />
  <meta property="og:description" content="$(Escape-Html $descText)" />
  <meta property="og:image" content="$ogImg" />
  <meta property="og:image:alt" content="$(Escape-Html $altText)" />
  <meta property="og:locale" content="fr_FR" />

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="$(Escape-Html $titleText)" />
  <meta name="twitter:description" content="$(Escape-Html $descText)" />
  <meta name="twitter:image" content="$ogImg" />

  <script type="application/ld+json">$jsonLd</script>
  <script>
    if (localStorage.getItem('histo14_theme') === 'dark' || (!localStorage.getItem('histo14_theme') && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    }
  </script>
  <script src="https://cdn.tailwindcss.com"></script>
  <script>tailwind.config = { darkMode: 'class' };</script>
  <link rel="stylesheet" href="../assets/css/style.css" />
</head>
<body class="bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-100 min-h-screen flex flex-col antialiased">

  <header class="sticky top-0 z-40 glass-nav border-b border-slate-200/70 dark:border-slate-800/80">
    <div class="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
      <a href="../#fleet" class="flex items-center gap-2 font-black text-sm sm:text-base text-slate-900 dark:text-white">
        <span class="w-8 h-8 rounded-xl bg-gradient-to-tr from-emerald-700 to-emerald-500 text-white flex items-center justify-center text-xs font-black">TCN</span>
        <span>TC <span class="text-emerald-600 dark:text-emerald-400">Normandie</span></span>
      </a>
      <div class="flex items-center gap-2">
        <a href="./" class="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold transition">Annuaire Parc</a>
        <a href="../?bus=$([System.Uri]::EscapeDataString($num))" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow transition">Ouvrir dans l'app</a>
      </div>
    </div>
  </header>

  <main class="max-w-5xl w-full mx-auto px-4 py-6 sm:py-8 flex-1">
    <nav aria-label="Fil d'Ariane" class="text-xs text-slate-500 dark:text-slate-400 mb-4 flex flex-wrap items-center gap-1.5">
      <a href="../" class="hover:text-emerald-600 font-semibold">Accueil</a>
      <span>/</span>
      <a href="./" class="hover:text-emerald-600 font-semibold">Parc Véhicules</a>
      <span>/</span>
      <a href="../?network=$([System.Uri]::EscapeDataString($netFull))" class="hover:text-emerald-600 font-semibold">$(Escape-Html $netShort)</a>
      <span>/</span>
      <span class="text-slate-800 dark:text-slate-200 font-bold">N° $(Escape-Html $num)</span>
    </nav>

    <article class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
      <figure class="relative h-64 sm:h-96 bg-slate-950 overflow-hidden">
        <img src="$primaryRelImg" alt="$(Escape-Html $altText)" title="$(Escape-Html $altText)" class="w-full h-full object-cover" onerror="this.src='../assets/img/no-photo-bus-tram.jpg'" />
        <div class="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-black/50 pointer-events-none"></div>
        <div class="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-3 py-1 rounded-xl bg-emerald-600 text-white font-black text-sm shadow">N° $(Escape-Html $num)</span>
            <span class="px-3 py-1 rounded-xl bg-blue-600/85 backdrop-blur-md text-white font-bold text-xs">$(Escape-Html $netFull)</span>
            <span class="px-3 py-1 rounded-xl backdrop-blur-md text-xs font-bold border $statusBadgeCls">$(Escape-Html $statusLabel)</span>
          </div>
          $photoCreditBadge
        </div>
        <figcaption class="absolute bottom-4 left-4 right-4 text-white">
          <h1 class="text-xl sm:text-3xl font-black tracking-tight drop-shadow">$(Escape-Html "$kindLabel $netShort N° $num — $model")</h1>
          <p class="text-xs sm:text-sm text-slate-300 mt-1">$(Escape-Html $operator) • Dépôt : $(Escape-Html $depot) • Mise en service : $(Escape-Html $svcDateFr)</p>
        </figcaption>
      </figure>

      <div class="p-5 sm:p-8">
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60">
            <div class="text-[11px] font-bold uppercase text-slate-400">Immatriculation</div>
            <div class="text-sm font-black font-mono mt-0.5">$(Escape-Html $plate)</div>
          </div>
          <div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60">
            <div class="text-[11px] font-bold uppercase text-slate-400">Motorisation</div>
            <div class="text-sm font-bold mt-0.5">$(Escape-Html $energy)</div>
          </div>
          <div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60">
            <div class="text-[11px] font-bold uppercase text-slate-400">Type / Gabarit</div>
            <div class="text-sm font-bold mt-0.5">$(Escape-Html $vType)</div>
          </div>
          <div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60">
            <div class="text-[11px] font-bold uppercase text-slate-400">Mise en service</div>
            <div class="text-sm font-bold mt-0.5">$(Escape-Html $svcDateFr)</div>
          </div>
        </div>

        <section class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
            <h2 class="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">Fiche Technique</h2>
            <dl class="space-y-2 text-sm">
              <div class="flex justify-between gap-4"><dt class="text-slate-500">Numéro de parc</dt><dd class="font-bold">N° $(Escape-Html $num)</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-slate-500">Réseau</dt><dd class="font-bold">$(Escape-Html $netFull)</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-slate-500">Exploitant</dt><dd class="font-semibold text-right">$(Escape-Html $operator)</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-slate-500">Dépôt</dt><dd class="font-semibold text-right">$(Escape-Html $depot)</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-slate-500">Livrée</dt><dd class="font-semibold text-right">$(Escape-Html $livery)</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-slate-500">Capacité</dt><dd class="font-semibold text-right">$(Escape-Html $capacity)</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-slate-500">Longueur / Portes</dt><dd class="font-semibold text-right">$(Escape-Html "$length • $doors portes")</dd></div>
              $(if ($vin) { "<div class=""flex justify-between gap-4""><dt class=""text-slate-500"">N° de châssis (VIN)</dt><dd class=""font-mono font-bold text-right"">$(Escape-Html $vin)</dd></div>" } else { '' })
            </dl>
          </div>

          <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex flex-col justify-between gap-4">
            <div>
              <h2 class="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">Lignes &amp; Affectations</h2>
              <div class="flex flex-wrap gap-1.5">$linesBadgesHtml</div>
              $(if ($notes) { "<p class=""mt-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"">$(Escape-Html $notes)</p>" } else { '' })
            </div>
            <div class="pt-3 border-t border-slate-200 dark:border-slate-700/70 flex flex-wrap gap-2">
              <a href="../?bus=$([System.Uri]::EscapeDataString($num))" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow transition">Voir fiche interactive complète →</a>
              <a href="../?network=$([System.Uri]::EscapeDataString($netFull))" class="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-xs font-bold transition">Tout le parc $(Escape-Html $netShort)</a>
            </div>
          </div>
        </section>

        $galleryHtml

        <section class="mt-6 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800">
          <h2 class="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">Historique du véhicule</h2>
          $historyHtml
        </section>

        <div class="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          $prevLinkHtml
          <a href="./" class="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline">Tous les véhicules TC Normandie</a>
          $nextLinkHtml
        </div>
      </div>
    </article>
  </main>

  <footer class="py-6 text-center text-xs text-slate-400 border-t border-slate-200 dark:border-slate-800/80">
    TC Normandie • Fiche parc générée pour $pageUrl
  </footer>
</body>
</html>
"@

  [System.IO.File]::WriteAllText((Join-Path $VehiculesDir "$slug.html"), $html, $utf8NoBom)
}

# 5. Generate vehicules/index.html (crawlable directory of every vehicle)
$groupedByNet = $vehicleRecords | Group-Object NetShort
$sectionsHtml = @()
foreach ($grp in $groupedByNet) {
  $cards = @()
  foreach ($rec in $grp.Group) {
    $v = $rec.Vehicle
    $media = $vehicleMediaMap[$rec.Slug]
    $hasReal = ($media -and $media.Count -gt 0)
    $badgePhoto = if ($hasReal) { '<span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">Photo</span>' } else { '' }
    $cards += "<a href=""$($rec.Slug).html"" class=""flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition shadow-sm""><div><span class=""font-mono font-black text-emerald-600 dark:text-emerald-400 text-sm"">N° $(Escape-Html $v.number)</span>$badgePhoto<div class=""text-xs text-slate-600 dark:text-slate-300 truncate max-w-[200px]"">$(Escape-Html $v.model)</div></div><span class=""text-[11px] font-semibold text-slate-400"">$(Escape-Html (Format-StatusLabel $v.status))</span></a>"
  }
  $sectionsHtml += @"
  <section class="mb-8">
    <h2 class="text-lg font-black text-slate-900 dark:text-white mb-3">Réseau $(Escape-Html $grp.Name) ($($grp.Count) véhicules)</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      $($cards -join "`n      ")
    </div>
  </section>
"@
}

$dirHtml = @"
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Annuaire complet des Bus &amp; Tramways Twisto, Nomad, Astuce, LiA | TC Normandie</title>
  <meta name="description" content="Index complet des $($vehicleRecords.Count) fiches véhicules TC Normandie : recherchez par numéro de parc un bus ou tramway Twisto (Caen), Astuce (Rouen), LiA (Le Havre) ou Nomad Car." />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="$BaseUrl/vehicules/" />
  <meta property="og:title" content="Annuaire des véhicules — TC Normandie" />
  <meta property="og:description" content="Toutes les fiches techniques et photos par numéro de parc sur Twisto, Astuce, LiA et Nomad Car." />
  <meta property="og:image" content="$shareFallbackImg" />
  <script>
    if (localStorage.getItem('histo14_theme') === 'dark' || (!localStorage.getItem('histo14_theme') && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('dark');
    }
  </script>
  <script src="https://cdn.tailwindcss.com"></script>
  <script>tailwind.config = { darkMode: 'class' };</script>
</head>
<body class="bg-slate-50 dark:bg-[#0B0F19] text-slate-800 dark:text-slate-100 min-h-screen">
  <header class="border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur sticky top-0 z-30">
    <div class="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
      <a href="../#fleet" class="font-black text-base">TC <span class="text-emerald-600 dark:text-emerald-400">Normandie</span></a>
      <a href="../#fleet" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">Retour au parc interactif</a>
    </div>
  </header>
  <main class="max-w-6xl mx-auto px-4 py-8">
    <h1 class="text-2xl sm:text-3xl font-black mb-2">Annuaire complet du parc véhicules ($($vehicleRecords.Count) fiches)</h1>
    <p class="text-sm text-slate-500 dark:text-slate-400 mb-8">Chaque fiche dispose de sa propre adresse indexée sur Google avec ses caractéristiques, affectations et photographies.</p>
    $($sectionsHtml -join "`n")
  </main>
</body>
</html>
"@
[System.IO.File]::WriteAllText((Join-Path $VehiculesDir 'index.html'), $dirHtml, $utf8NoBom)

# 6. Generate sitemap.xml including image:image tags for real photos
$sitemapLines = [System.Collections.Generic.List[string]]::new()
$sitemapLines.Add('<?xml version="1.0" encoding="UTF-8"?>')
$sitemapLines.Add('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">')

$staticPages = @(
  @{ loc = "$BaseUrl/"; freq = 'daily'; prio = '1.0' },
  @{ loc = "$BaseUrl/vehicules/"; freq = 'daily'; prio = '0.95' },
  @{ loc = "$BaseUrl/?tab=lines"; freq = 'weekly'; prio = '0.9' },
  @{ loc = "$BaseUrl/?tab=movements"; freq = 'weekly'; prio = '0.85' },
  @{ loc = "$BaseUrl/?tab=news"; freq = 'weekly'; prio = '0.85' },
  @{ loc = "$BaseUrl/?tab=gallery"; freq = 'weekly'; prio = '0.8' },
  @{ loc = "$BaseUrl/?tab=about"; freq = 'monthly'; prio = '0.6' },
  @{ loc = "$BaseUrl/?network=Twisto"; freq = 'weekly'; prio = '0.9' },
  @{ loc = "$BaseUrl/?network=Astuce%20(Rouen)"; freq = 'weekly'; prio = '0.85' },
  @{ loc = "$BaseUrl/?network=LiA%20(Le%20Havre)"; freq = 'weekly'; prio = '0.85' },
  @{ loc = "$BaseUrl/?network=Nomad%20Car%20(Normandie)"; freq = 'weekly'; prio = '0.8' }
)

foreach ($sp in $staticPages) {
  $sitemapLines.Add('  <url>')
  $sitemapLines.Add("    <loc>$(Escape-Xml $sp.loc)</loc>")
  $sitemapLines.Add("    <lastmod>$todayIso</lastmod>")
  $sitemapLines.Add("    <changefreq>$($sp.freq)</changefreq>")
  $sitemapLines.Add("    <priority>$($sp.prio)</priority>")
  $sitemapLines.Add('  </url>')
}

foreach ($rec in $vehicleRecords) {
  $v = $rec.Vehicle
  $loc = "$BaseUrl/vehicules/$($rec.Slug).html"
  $media = $vehicleMediaMap[$rec.Slug]
  $prio = if ($media -and $media.Count -gt 0) { '0.85' } else { '0.7' }
  $sitemapLines.Add('  <url>')
  $sitemapLines.Add("    <loc>$(Escape-Xml $loc)</loc>")
  $sitemapLines.Add("    <lastmod>$todayIso</lastmod>")
  $sitemapLines.Add('    <changefreq>weekly</changefreq>')
  $sitemapLines.Add("    <priority>$prio</priority>")
  if ($media -and $media.Count -gt 0) {
    foreach ($m in $media) {
      $caption = "$($rec.NetShort) N° $($v.number) — $($v.model)"
      $sitemapLines.Add('    <image:image>')
      $sitemapLines.Add("      <image:loc>$(Escape-Xml $m.AbsUrl)</image:loc>")
      $sitemapLines.Add("      <image:title>$(Escape-Xml $caption)</image:title>")
      $sitemapLines.Add("      <image:caption>$(Escape-Xml $caption)</image:caption>")
      $sitemapLines.Add('    </image:image>')
    }
  }
  $sitemapLines.Add('  </url>')
}

$sitemapLines.Add('</urlset>')
[System.IO.File]::WriteAllText((Join-Path $RootDir 'sitemap.xml'), ($sitemapLines -join "`n"), $utf8NoBom)

# 5. Sync lightweight fallback data/fleet.json and fleet.json (no huge inline base64 blobs)
if ($vehicles -and $vehicles.Count -gt 0) {
  $cleanFleetForJson = @()
  foreach ($rec in $vehicleRecords) {
    $vCopy = $rec.Vehicle | ConvertTo-Json -Depth 15 | ConvertFrom-Json
    $media = $vehicleMediaMap[$rec.Slug]
    if ($vCopy.photo -and ([string]$vCopy.photo -match '^data:image/')) {
      if ($media -and $media.Count -gt 0 -and $media[0].RelUrl) {
        $vCopy.photo = ([string]$media[0].RelUrl) -replace '^\.\./', ''
      } else {
        $vCopy.photo = ''
      }
    }
    if ($vCopy.history -is [System.Collections.IEnumerable] -and -not ($vCopy.history -is [string])) {
      $cleanHist = @()
      foreach ($h in $vCopy.history) {
        if ($h -and $h.PSObject.Properties['url'] -and ([string]$h.url -match '^data:image/')) {
          $h.url = ''
        }
        $cleanHist += $h
      }
      $vCopy.history = $cleanHist
    }
    $cleanFleetForJson += $vCopy
  }
  $fleetJsonText = $cleanFleetForJson | ConvertTo-Json -Depth 15
  [System.IO.File]::WriteAllText((Join-Path $RootDir 'data\fleet.json'), $fleetJsonText, $utf8NoBom)
  [System.IO.File]::WriteAllText((Join-Path $RootDir 'fleet.json'), $fleetJsonText, $utf8NoBom)
  Write-Host "Synced data/fleet.json and fleet.json ($($cleanFleetForJson.Count) vehicles, lightweight)."
}

Write-Host "Generated $($vehicleRecords.Count) vehicle pages + directory + sitemap.xml."
