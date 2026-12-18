// Put real links in the static HTML. They still work without a router or a
// service worker. The embedded reader uses the permanent parent bar instead.
module.exports = function navigation(html, page, web) {
  const home = page === "home";
  const target = web ? "../index.html" : "./开始试用.html";
  const chat = web ? '<a href="/#/chat" class="campus-chat">← 返回对话</a>' : "";
  const hub = home ? "" : `<a href="${target}" class="campus-home">${web ? "" : "← "}工作台</a>`;
  const menu = `<span data-campus-nav="${page}">${chat}${hub}</span>`;
  const css = `
    [data-campus-nav]{display:inline-flex;flex:none;gap:4px;align-items:center;white-space:nowrap;line-height:1.3}
    header [data-campus-nav] a{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:36px;border-radius:9px;padding:0 10px;background:#e5f1ea;color:#155d50;letter-spacing:0;font:600 13px/1.3 system-ui,sans-serif;text-decoration:none;margin:0}
    header [data-campus-nav] .campus-home{background:#f0f3ec;color:#3c6154}
    header [data-campus-nav] a:hover{background:#d2e6dd;color:#104539}
    header [data-campus-nav] a:focus-visible{outline:2px solid #16715d;outline-offset:1px}
    html[data-hosted] [data-campus-nav],[data-campus-nav]:empty{display:none}
    dialog.campus-question{box-sizing:border-box;width:min(540px,94vw);max-height:90dvh;overflow:auto;padding:22px;text-align:left;color:#173b35;background:#fffefa;border:1px solid #dae4db;border-radius:18px}
    dialog.campus-question h2{margin:0;font-size:19px}
    dialog.campus-question p{margin:10px 0 13px;color:#49655e;font-size:14px;line-height:1.65}
    dialog.campus-question textarea{display:block;box-sizing:border-box;width:100%;min-height:100px;max-height:44dvh;border:1px solid #c7d4cb;border-radius:10px;color:#1f423a;background:white;line-height:1.7;font-size:16px;padding:12px;resize:vertical}
    dialog.campus-question div{display:flex;justify-content:flex-end;gap:10px}
    dialog.campus-question button{min-height:40px;flex-shrink:0}
    @media print {[data-campus-nav]{display:none!important}}
    /* A desktop split pane can be narrower than a tablet. The host marks
       handheld frames from the page width, not from the iframe width. */
    @media screen and (max-width:1023.98px){
      html:is(:not([data-hosted]),[data-mobile-tool]) body :is(input,textarea,select){font-size:max(16px,1em)!important}
      html:is(:not([data-hosted]),[data-mobile-tool]){overscroll-behavior:none;-webkit-text-size-adjust:100%}
      html:is(:not([data-hosted]),[data-mobile-tool]) :is(button,a,label){-webkit-tap-highlight-color:transparent}
    }
    @media(max-width:1100px){
      html:not([data-hosted]) .mast .local,html:not([data-hosted]) .mast .brand strong,html:not([data-hosted]) #header .product{display:none}
    }
    @media(max-width:740px){
      header [data-campus-nav] a{padding:0 7px;font-size:12px}
      html:not([data-hosted]) header:has([data-campus-nav="home"]:not(:empty)) .tag,
      html:not([data-hosted]) #header .local,html:not([data-hosted]) #app header .sub,
      html:not([data-hosted]) #app header #fileLabel{display:none}
      html:not([data-hosted]) #app header .head{margin-left:auto}
    }
    @media(max-width:550px){
      html:not([data-hosted]) .mast .brand,html:not([data-hosted]) #app header .brand,
      html:not([data-hosted]) body.reading #header .brand{display:none}
      html:not([data-hosted]) #app header,
      html:not([data-hosted]) #header,
      html:not([data-hosted]) .mast{padding-inline:8px;gap:6px}
      html:not([data-hosted]) #app header .head{gap:4px}
    }
    @media(max-width:380px){
      header [data-campus-nav] a{font-size:12px;padding-inline:5px}
      html:not([data-hosted]) #app header .head button{padding-inline:6px}
      html:not([data-hosted]) #header .brand .logo{display:none}
      html:not([data-hosted]) .mast .subjectButton{padding-inline:4px}
    }`;
  if (!html.includes("<!--campus-nav-->")) throw Error("Missing navigation in " + page);
  return html.replace("viewport-fit=cover", "viewport-fit=cover,interactive-widget=resizes-content").replace("<!--campus-nav-->", () => menu).replace("</style>", () => css + "</style>");
};
