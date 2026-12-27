// Keys are the only image identifiers accepted from the renderer for featured games.
export const screenshots:Record<string,string[]> = {
  xonotic: ['005','007','009','013'].map(n => 'https://xonotic.org/m/uploads/2012/07/frontpage_' + n + '.jpg'),
  '0ad': ['a_valley_of_queens','give_them_a_volley','gaul_wonder','giza_plateau'].map(n => 'https://play0ad.com/wp-content/gallery/screenshots/'+n+'.jpg'),
  veloren: ['0.50cacb0aa6b9efab','1.d9d7c2ae50411199','2.aad0ddaa8cb1e1a1','3.7a2099f859483d2d'].map(n=>'https://veloren.net/processed_images/gallery-'+n+'.jpg'),
  stk: [1,2,3,4].map(n=>'https://supertuxkart.net/assets/gallery/STK1.3_'+n+'.jpg'),
  wesnoth: [1,2,3,4].map(n=>'https://www.wesnoth.org/images/sshots/wesnoth-1.20.0-'+n+'.jpg'),
  mindustry: ['1.d25af17a','2.0d4f9a35','3.88567664','header.1a067378'].map(n=>'https://mindustrygame.github.io/'+n+'.webp')
}
export function imageURL(key:string): string | undefined {
  const builtin = /^([a-z0-9]+)-(\d)\.jpg$/.exec(key)
  if (builtin && Object.hasOwn(screenshots,builtin[1])) return screenshots[builtin[1]][Number(builtin[2])]
  const api = /^ftg-(\d{1,7})-([a-zA-Z0-9_-]{1,150})\.jpg$/.exec(key)
  if (api) return 'https://www.freetogame.com/g/'+api[1]+'/'+api[2]+'.jpg'
}
