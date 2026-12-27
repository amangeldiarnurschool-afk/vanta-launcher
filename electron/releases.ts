// Pinned Windows builds. Only main-process code selects URLs, digests and entry points.
// Asset digests are from the projects' GitHub releases, SourceForge download page,
// releases.wildfiregames.com/*.sha256sum and dl.xonotic.org/*.sha512.
export type Asset = {
  url: string
  digest: string
  bytes: number
  file: string
}

export type Release = Asset & {
  entry: string
  extra?: Asset
}

export const releases: Readonly<Record<string, Release>> = {
  xonotic: {
    url: 'https://dl.xonotic.org/xonotic-0.8.6.zip',
    file: 'xonotic-0.8.6.zip',
    bytes: 1238439495,
    digest: 'cb39879e96f19abb2877588c2d50c5d3e64dd68153bec3dd1bebedf4d765e506afa419c28381d7005aed664cb1a042571c132b5b319e4308cab67745d996c2a6',
    entry: 'Xonotic/xonotic.exe',
  },
  stk: {
    url: 'https://github.com/supertuxkart/stk-code/releases/download/1.5/SuperTuxKart-1.5-win.zip',
    file: 'SuperTuxKart-1.5-win.zip',
    bytes: 922430727,
    digest: '9df7e2d67e8562127a3bb633030f1bd4ee77fa9e7f0ae110897473025af8acdc',
    entry: 'SuperTuxKart-1.5-win/stk-code/build-x86_64/bin/supertuxkart.exe',
  },
  '0ad': {
    url: 'https://releases.wildfiregames.com/0ad-0.28.0-win64.exe',
    file: '0ad-0.28.0-win64.exe',
    bytes: 1616727146,
    digest: '9b5e1a16d4e0df9c84e052f56fb75da69518d5634c88d2b38db69baee63c16a1',
    entry: '0ad-0.28.0-win64.exe',
  },
  mindustry: {
    url: 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jre_x64_windows_hotspot_21.0.13.1_2.zip',
    file: 'temurin-21.zip',
    bytes: 49108427,
    digest: 'e15ee1e54a5a3b38027a09cedfa87bc3348d7dd3ce50866dd3d9671d7fffc6c1',
    entry: 'jdk-21.0.13.1+2-jre/bin/javaw.exe',
    extra: {
      url: 'https://github.com/Anuken/Mindustry/releases/download/v160.9/Mindustry.jar',
      file: 'Mindustry.jar',
      bytes: 88584607,
      digest: '6ba1e7d9464d212eba7b1aa1808a1812b9924c0be766faa4a54a2f1511fb31a1',
    },
  },
  wesnoth: {
    url: 'https://downloads.sourceforge.net/project/wesnoth/wesnoth-1.18/wesnoth-1.18.8/wesnoth-1.18.8-win64.exe',
    file: 'wesnoth-1.18.8-win64.exe',
    bytes: 440965176,
    digest: '464a2edfce8a0fe08e9956a363785938970254ee385672388bb8ba3556d8a09c',
    entry: 'wesnoth-1.18.8-win64.exe',
  },
  veloren: {
    url: 'https://github.com/veloren/veloren/releases/download/weekly/weekly-windows-x86_64-2026-12-23T20_03.zip',
    file: 'veloren-weekly-win64.zip',
    bytes: 524541251,
    digest: 'c1bebf916febf0353d9606f57c57a558f37bfa3068a9360b4952459325eaa220',
    entry: 'veloren-voxygen.exe',
  },
}
