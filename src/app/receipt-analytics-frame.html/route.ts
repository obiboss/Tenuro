import { NextResponse } from "next/server";
import { receiptGeneratorLocations } from "@/lib/receipt-generator-locations";
export const dynamic = "force-dynamic";
export function GET() {
  const id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
  if (!id || !/^G-[A-Z0-9]+$/.test(id))
    return new NextResponse(null, { status: 204 });
  const paths = [
    "/receipt-generator",
    ...receiptGeneratorLocations.map(
      (location) => `/receipt-generator/${location.slug}`,
    ),
  ];
  const html = `<!doctype html><html><head><meta name="referrer" content="no-referrer"><title>BOPA analytics</title></head><body><script>
  window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}
  gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
  gtag('js',new Date());var configured=false;
  var allowed=['page_view','receipt_page_view','receipt_generate_attempt','receipt_created','receipt_pdf_ready','receipt_template_click','receipt_sample_click','receipt_generation_blocked'];
  var paths=${JSON.stringify(paths)};
  window.addEventListener('message',function(e){
    if(e.source!==window.parent||e.origin!==new URL(document.URL).origin)return;
    var m=e.data;if(!m)return;
    if(m.name==='ping'){window.parent.postMessage('bopa-ga-ready','*');return;}
    if(!allowed.includes(m.name)||!paths.includes(m.path)||!/^[a-f0-9-]{36}$/.test(m.clientId)||!/^[0-9]{10}$/.test(m.sessionId))return;
    var a=m.acquisition||{};var ref='';try{var u=new URL(a.pageReferrer);if(u.protocol==='https:'&&/^(www\.|m\.|l\.|lm\.|web\.)?(google\.(com|com\.ng|co\.uk)|facebook\.com)$/.test(u.hostname))ref=u.origin+'/';}catch{}
    var params={session_id:Number(m.sessionId),page_location:'https://boldverseproperty.com'+m.path,page_title:m.path==='/receipt-generator'?'House Rent Receipt in Nigeria':'BOPA',page_referrer:ref};
    if(['receipt_launch','receipt_evergreen'].includes(a.campaignName)){
      params.campaign_name=a.campaignName;
      if(['facebook','google','bopa_newsletter'].includes(a.campaignSource))params.campaign_source=a.campaignSource;
      if(['social','cpc','email'].includes(a.campaignMedium))params.campaign_medium=a.campaignMedium;
      if(['sample_preview','receipt_demo'].includes(a.campaignContent))params.campaign_content=a.campaignContent;
    }
    if(!configured){gtag('config','${id}',Object.assign({send_page_view:false,client_storage:'none',client_id:m.clientId,allow_google_signals:false,allow_ad_personalization_signals:false},params));configured=true;}
    if(m.name==='receipt_generation_blocked'&&['validation','quota','generation'].includes(m.reason))params.reason=m.reason;
    gtag('event',m.name,params);
  });window.parent.postMessage('bopa-ga-ready','*');
  </script><script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script></body></html>`;
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'unsafe-inline' https://www.googletagmanager.com; connect-src https://*.google-analytics.com https://*.analytics.google.com; img-src https://*.google-analytics.com data:; frame-ancestors 'self'",
    },
  });
}
