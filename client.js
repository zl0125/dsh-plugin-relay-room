// Generated from client/* by scripts/build-client.mjs — edit files under client/ and run npm run build:client.
window.__ModuleLoader__.load({
  id: 'dsh-plugin-relay-room',
  factory(require) {
    'use strict';
    const React = require('react');
    const { MarkdownText,FileTypeIcon,StateDot,Menu,IconAgentPresetOutlineRegular,IconChevronDownOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives/client');
    const { createElement: h, useState: state, useRef: ref, useEffect: effect, Fragment } = React;
    const memo = React.memo || (fn => fn), useMemo = React.useMemo || (fn => fn()), useCallback = React.useCallback || (fn => fn);
    const panel = 'dsh-plugin-relay-room';
    const css = `
.rr7 .rrResults{container-type:inline-size;min-width:0;margin:10px 0}
.rr7 .rrDocuments{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@container (max-width:540px){.rr7 .rrDocuments{grid-template-columns:minmax(0,1fr)}}
.rr7 .rrCard{display:flex;align-items:center;gap:4px;min-width:0;background:var(--tint);border:1px solid var(--line);border-radius:12px;padding-right:10px}
.rr7 .rrResults button.rrPreview{flex:1;min-width:0;justify-content:flex-start;gap:10px;padding:10px;border:none;border-radius:11px}
.rr7 .rrReferences{max-width:850px;margin:8px 0}
.rr7 .rrReference{min-width:0;overflow-wrap:anywhere}
.rr7 .rrReference button.rrFileLink{width:100%;min-width:0;justify-content:flex-start;gap:10px;padding:10px;border:1px solid var(--line);border-radius:12px;background:var(--tint)}
.rr7 .rrReference button.rrFileLink:hover{background:var(--dsw-alias-interactive-bg-hover)}
.rr7 .slab .rrReference button.rrFileLink{border:0;background:transparent;padding:0}
.rr7 .rrReference .rrDocBody{grid-template-columns:minmax(0,1fr);text-align:left}
.rr7 .rrDocIcon{display:grid;place-items:center;width:38px;height:38px;flex:none;border-radius:9px;border:1px solid var(--line);background:var(--bg)}
.rr7 .rrDocBody{min-width:0;display:grid;gap:3px;font-size:13px;font-weight:500}
.rr7 .rrDocBody small{font-size:11px;font-weight:400;color:var(--dim)}
.rr7 .rrResults button.rrOpen{border-radius:6px;padding:4px 6px;font-size:12px;flex:none}
.rr7 .rrChanges{border:1px solid var(--line);border-radius:12px;overflow:hidden;margin-bottom:12px}
.rr7 .rrResults .rrChanges button{width:100%;border:0;border-radius:0;justify-content:flex-start}
.rr7 .rrChanges .rrPreview{background:var(--tint);display:flex}
.rr7 .rrChangeList{border-top:1px solid var(--line);padding:3px 0}
.rr7 .rrResults .rrChangeList button{padding:6px 13px;font-size:12px;justify-content:space-between}
.rr7 .rrResults .rrChangeList button.rrToggle{justify-content:flex-start}
.rr7 .rrCounts{flex:none;white-space:nowrap;font-size:11px;font-variant-numeric:tabular-nums}
.rr7 .rrPlus{color:var(--dsw-alias-state-success-primary)}.rr7 .rrMinus{color:var(--warn)}
.rr7.rrReview{flex-direction:column;padding:0;font-size:12px;overflow:auto}
.rr7.rrReview>.row{padding:5px;gap:3px;border-bottom:1px solid var(--line)}.rr7.rrReview select{flex:1;min-width:min(150px,100%);padding:4px}
.rr7 .rrDiff{overflow:auto;flex:1;min-height:90px;font:12px/1.65 monospace;tab-size:4;white-space:pre;overflow-wrap:normal}
.rr7 .rrDiff.wrap{white-space:pre-wrap;overflow-wrap:anywhere}
.rr7 .rrHunk{background:var(--tint);color:var(--dim);padding:4px 10px}
.rr7 .rrDiff{display:grid;align-content:start;grid-template-columns:minmax(max-content,1fr)}
.rr7 .rrDiff.split{grid-template-columns:repeat(2,minmax(max-content,1fr))}
.rr7 .rrDiff.wrap{grid-template-columns:minmax(0,1fr)}.rr7 .rrDiff.split.wrap{grid-template-columns:repeat(2,minmax(0,1fr))}
.rr7 .rrDiffRow{display:contents}.rr7 .rrDiff>.rrHunk,.rr7 .rrDiff>.sub{grid-column:1/-1}
.rr7 .rrDiffRow code{display:flex;font:inherit}.rr7 .rrDiffRow code+code{border-left:1px solid var(--line)}
.rr7 .rrDiffRow code span{min-width:4em;flex:none;text-align:right;user-select:none;padding-right:1em;color:var(--dim)}
.rr7 .rrDiffRow [data-sign="+"]{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 13%,var(--bg))}.rr7 .rrDiffRow [data-sign="-"]{background:color-mix(in srgb,var(--warn) 13%,var(--bg))}
.rr7 .column.rrSized{position:relative}
.rr7 .permissionNav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:2px 0 12px}
.rr7 .permissionNav button{justify-content:flex-start;min-height:35px;padding:7px 10px;border-radius:9px;background:var(--tint)}
.rr7 .permissionNav button.sel{background:var(--wash);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 24%,var(--line))}
.rr7 .permissionCard{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--line);border-radius:11px;background:var(--bg)}
.rr7 .permissionCard>.line{gap:7px}.rr7 .permissionSwitches{display:grid;grid-template-columns:1fr 1fr;gap:5px 8px}
.rr7 .permissionSwitches .check{font-size:12px;gap:6px;color:var(--dim)}
.rr7 .permissionCard details{border-top:1px solid var(--line);padding-top:6px}
.rr7 .rrSized>.scroll,.rr7 .rrSized>.dock{padding-inline-start:0;padding-inline-end:var(--dsh-chat-end-inset,0px)}
.rr7 .rrSized>.scroll>.flow{width:calc(100% - 48px);max-width:var(--dsh-chat-content-width,820px);margin-inline:auto}
.rr7 .rrSized>.dock>.flow{width:calc(100% - 32px);max-width:var(--dsh-composer-card-max-width,calc(var(--dsh-chat-content-width,820px) + 32px));margin-inline:auto}
[data-conversation-content]:has(.rr7.rrCentral .rrSized)>[data-width-handle]{top:58px}
[data-conversation-content]:has(.rr7.rrCentral .rrSized>details.hint)>[data-width-handle]{top:102px}
[data-conversation-content]:has(.rr7.rrCentral:not(:has(.rrSized)),.rr7.rrCentral .rrSplit.hasPanel)>[data-width-handle]{display:none}
[data-conversation-content]:has(.rr7.rrCentral .historyList)>[data-width-handle]{pointer-events:none}
.rr7 .rrHistory{position:absolute;left:0;top:46%;transform:translateY(-50%);z-index:4;display:flex;align-items:center}
.rr7 .rrHistory .ticks{width:20px;display:flex;flex-direction:column;align-items:flex-start;padding:0 0 0 5px;border:0;gap:0;background:transparent;cursor:pointer}
.rr7 .rrHistory+.scroll{min-width:0}.rr7 .rrHistory .historyList{left:19px}
.rr7 .ticks i{display:block;width:8px;height:clamp(4px,1vh,10px);position:relative}
.rr7 .ticks i:before{content:'';position:absolute;top:50%;left:0;width:100%;height:2px;background:currentColor;opacity:.15;border-radius:2px}
.rr7 .ticks i.current{width:16px}.rr7 .ticks i.current:before{opacity:.95}
.rr7 .historyList{position:absolute;left:21px;top:50%;transform:translateY(-50%);width:min(340px,80cqw);max-height:52vh;overflow:auto;overscroll-behavior:contain;padding:8px;border:1px solid var(--line);border-radius:12px;background:var(--bg,Canvas);color:var(--ink);box-shadow:0 6px 28px #0002}
.rr7 .historyList button{display:block;text-align:left;width:100%;border:0;padding:7px 9px}.rr7 .historyList button[aria-current=true]{color:var(--accent);background:var(--wash)}
.rr7 .historyList small{display:block;font-size:11px;color:var(--dim)}.rr7 .historyList span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rr7 .contextPresets{display:flex;flex-wrap:wrap;gap:6px}.rr7 .contextPresets button{flex:1;white-space:nowrap}
@container rrChat (max-width:640px){.rr7 .rrHistory{display:none}}
@container rr (max-width:408px){.rr7 .rrSized>.scroll>.flow,.rr7 .rrSized>.dock>.flow{width:calc(100% - 20px)}}
.rr7{--bg:var(--dsw-alias-bg-base);--tint:var(--dsw-alias-bg-layer-1);--line:var(--dsw-alias-border-l1);--ink:var(--dsw-alias-label-primary);--dim:var(--dsw-alias-label-secondary);--accent:var(--dsw-alias-button-primary-fill);--warn:var(--dsw-alias-state-error-primary);--wash:color-mix(in srgb,var(--accent) 10%,var(--bg));position:relative;display:flex;flex:1;padding:0;height:100%;width:100%;min-width:0;min-height:0;overflow:hidden;color:var(--ink);background:var(--bg);font:inherit;font-size:14px;line-height:1.55;container:rr / inline-size;overflow-wrap:anywhere;padding-inline-start:var(--dsh-frame-leading-clearance,0px)}
.rr7 .rrMarkdown{min-width:0;max-width:100%;overflow-x:auto;white-space:normal;margin-block:6px}.rr7 .rrMarkdown img{display:block;max-width:100%;max-height:min(55vh,440px);border-radius:10px;cursor:zoom-in;object-fit:contain}.rr7 .rrMarkdown td img{max-height:min(45vh,360px)}
.rr7 .sendOptions{display:flex;align-items:center;flex-wrap:wrap;gap:4px;padding:6px 0;max-height:19vh;overflow:auto;border-top:1px solid var(--line)}
.rr7 .sendOptions button,.rr7 .toolbar .modeChip{font-size:13px;padding:4px 7px;border-color:transparent}
.rr7 .compose .modeChip{min-width:0;background:var(--tint);border-radius:16px}
.rr7 .compose .rrChoices{max-height:min(34vh,320px);overflow:auto;overscroll-behavior:contain;border-block:1px solid var(--line);padding:8px 4px;display:grid;gap:8px}
.rr7 .rrChoices .row{gap:4px}.rr7 .rrChoices button{font-size:13px;padding:5px 8px}.rr7 .rrChoices summary{color:var(--dim);font-size:13px;cursor:pointer}
.rr7 .rrProgress{margin-bottom:7px;border-radius:12px;background:var(--tint);padding:5px 8px;gap:4px}.rr7 .rrProgress .grow{min-width:110px;justify-content:flex-start}
.rr7 .rrCopy{position:relative;display:inline-flex}.rr7 .rrCopy button{transition:none}.rr7 .rrCopy [role=status]{position:absolute;bottom:100%;left:0;z-index:3;white-space:nowrap;pointer-events:none;border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:8px;padding:4px 9px;font-size:13px}
.rr7 .rrRecap{font-size:12px;color:var(--dim);margin-bottom:4px}.rr7 .rrRecap .cut{min-width:0}.rr7 .rrRecap button.bare{padding:3px 5px}
@container rrChat (max-width:400px){.rr7 .rrSized .compose .toolbar{gap:2px;flex-wrap:nowrap}.rr7 .compose .modeChip{max-width:calc(100% - 118px);font-size:12px}.rr7 .modeChip .cut{min-width:0}.rr7 .modeChip .rrScope{flex:none;white-space:nowrap}.rr7 .toolbar>button:not(.modeChip){flex:none}}
.rr7 .routeHint{font-size:12px;color:var(--dim);line-height:1.55;overflow-wrap:anywhere;max-height:5em;overflow:auto;padding:3px 6px}
.rr7 .routeHint.danger{color:var(--warn)}
.rr7 :not(:where(.rrMarkdown *)){box-sizing:border-box;min-width:0}.rr7 :is(h2,h3,h4,p,pre):not(:where(.rrMarkdown *)){margin:0}.rr7 h2:not(:where(.rrMarkdown *)){font-size:21px;line-height:1.35;letter-spacing:-.02em}.rr7 h3:not(:where(.rrMarkdown *)){font-size:16px}.rr7 small,.rr7 .sub{font-size:12px;color:var(--dim)}.rr7 .tag{font-size:11px;letter-spacing:.1em;font-weight:600;color:var(--accent)}
.rr7 :is(button,input,textarea,select):not(:where(.rrMarkdown *)){font:inherit;color:inherit;line-height:1.45;background:var(--bg);border:1px solid var(--line);border-radius:9px;padding:7px 9px;max-width:100%}.rr7 :is(input,textarea,select){width:100%}.rr7 textarea{resize:vertical;min-height:66px;max-height:26vh}.rr7 :focus-visible{outline:2px solid var(--accent);outline-offset:1px}.rr7 button:not(:where(.rrMarkdown *)){display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13px;background:transparent;cursor:pointer;text-align:left;transition:background .12s}.rr7 button:not(:disabled):hover,.rr7 summary:hover{background:var(--dsw-alias-interactive-bg-hover)}.rr7 button:disabled{cursor:default;opacity:.45}.rr7 button.solid{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-inverted);border-color:transparent}.rr7 button.solid:not(:disabled):hover{background:var(--dsw-alias-button-primary-hover)}.rr7 button.solid.danger{background:var(--warn);color:#fff}.rr7 button.solid.danger:not(:disabled):hover{background:color-mix(in srgb,var(--warn) 86%,#000)}.rr7 button.bare{border-color:transparent;padding:5px 7px}.rr7 .danger{color:var(--warn)}.rr7 .accent,.rr7 button.sel{color:var(--accent)}.rr7 button.sel,.rr7 .hint{background:var(--wash)}.rr7 .hint{border-radius:10px;padding:10px 12px;font-size:13px}.rr7 .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.rr7 .line{display:flex;gap:8px;align-items:center}.rr7 .grow{flex:1}.rr7 .stack{display:flex;flex-direction:column;gap:13px}.rr7 .stack>*{flex-shrink:0}.rr7 .cut{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rr7 .slab{border:1px solid var(--line);border-radius:13px;padding:13px;display:flex;flex-direction:column;gap:9px}.rr7 .slab>*,.rr7 .side>*{flex-shrink:0}.rr7 .side{width:310px;max-width:100%;background:var(--bg);overflow:auto;overscroll-behavior:contain;padding:16px;border-left:1px solid var(--line);position:relative;z-index:3}.rr7 .rail{width:236px;border:0;border-right:1px solid var(--line);padding:14px;background:var(--tint)}.rr7 .bar{display:flex;align-items:center;gap:6px;min-height:58px;border-bottom:1px solid var(--line);padding:8px 15px}.rr7 .nav{width:100%;justify-content:flex-start;flex-wrap:nowrap;padding:10px;border:0}.rr7 .column{display:flex;flex-direction:column;min-height:0;flex:1;position:relative}.rr7 .column>*{flex-shrink:0}.rr7 .scroll{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;padding:24px 20px}.rr7 .center{margin:auto;width:min(100%,570px);padding-block:clamp(10px,6vh,100px)}.rr7 .flow{width:min(100%,820px);margin:0 auto}.rr7 .field{display:grid;gap:5px;font-size:13px}.rr7 .check{display:flex;align-items:center;gap:9px}.rr7 input[type=checkbox],.rr7 input[type=radio]{width:16px;height:16px;flex:none;padding:0;margin:0;border:0;border-radius:0;background:transparent;accent-color:var(--accent);cursor:pointer}.rr7 .ava{display:inline-grid;place-items:center;flex:none;width:32px;height:32px;font-size:14px;font-weight:600;border-radius:11px;color:var(--person,var(--accent));background:color-mix(in srgb,currentColor 12%,var(--bg));border:1px solid color-mix(in srgb,currentColor 14%,transparent)}.rr7 svg{flex:none}.rr7 .msg{display:flex;gap:11px;padding:7px 4px;margin-bottom:14px;scroll-margin:20px;border-radius:13px;align-items:flex-start;content-visibility:auto;contain-intrinsic-size:auto 120px}.rr7 .msg.flash{background:var(--wash)}.rr7 .mine{flex-direction:row-reverse;text-align:right}.rr7 .mine .row{justify-content:flex-end}.rr7 .mine .copy{display:inline-block;max-width:100%;text-align:left;border-radius:16px 4px 16px 16px;background:var(--wash);padding:10px 14px}.rr7 .copy{font-size:var(--dsh-content-font-size,15px);line-height:1.7;white-space:pre-wrap;margin:4px 0;overflow-wrap:anywhere;user-select:text}.rr7 .copy pre{padding:12px;border-radius:10px;background:var(--dsw-alias-markdown-code-block);overflow:auto;white-space:pre;font-size:13px}.rr7 .copy code{background:var(--tint);padding:1px 4px;border-radius:4px}.rr7 .copy a{color:var(--dsw-alias-link)}.rr7 .mini button{font-size:12px;padding:2px 5px;color:var(--dim)}.rr7 .mini{gap:3px}.rr7 .dock{padding:6px 18px 16px;max-height:55%;overflow:auto}.rr7 .compose{border:1px solid var(--dsw-alias-border-l2);box-shadow:0 3px 16px color-mix(in srgb,var(--ink) 5%,transparent);padding:10px 12px;border-radius:18px}.rr7 .compose:focus-within{border-color:color-mix(in srgb,var(--accent) 60%,var(--line))}.rr7 .compose .draft{border:0;outline:0;padding:3px 2px;font-size:15px;background:transparent;display:block}.rr7 .compose select{width:auto;max-width:145px;font-size:12px;padding:5px;border:0;background:var(--tint)}.rr7 .compose .row{gap:5px}.rr7 .compose .suggest{max-height:130px;overflow:auto}.rr7 summary{cursor:pointer;border-radius:6px;padding:4px 0}.rr7 details[open]>summary{margin-bottom:8px}.rr7 .note{margin:8px 12px;padding:8px 10px;border:1px solid currentColor;max-height:24%;overflow:auto;font-size:13px;border-radius:10px}.rr7 .big{display:grid;place-items:center;width:55px;height:55px;border-radius:18px;background:var(--wash);color:var(--accent)}.rr7 dialog{background:var(--dsw-alias-bg-overlay);border:1px solid var(--line);color:var(--ink);border-radius:16px;padding:20px;width:420px;max-width:95vw;margin:auto;max-height:85vh;overflow:auto;white-space:pre-wrap}.rr7 dialog::backdrop{background:var(--dsw-alias-bg-mask-2)}.rr7 .fold{display:none}.rr7 img{max-height:340px;max-width:100%;object-fit:contain;border-radius:9px}.rr7 .chips{display:flex;gap:6px;flex-wrap:wrap}.rr7 .chips button{max-width:190px}.rr7 .muted{color:var(--dim)}
.rr7 .rrSplit{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);flex:1 1 0;min-height:0;overflow:hidden}
.rr7 .rrSplit.hasPanel{grid-template-columns:minmax(0,1fr) clamp(300px,26cqi,390px)}
.rr7 .rrSplit>.rrSized{min-width:0;min-height:0;overflow:hidden;container:rrChat / inline-size}
.rr7 .rrSplit>.side{width:100%;min-height:0;padding:0 16px 16px;gap:12px;scrollbar-gutter:stable;z-index:auto}
.rr7 .rrPanelTitle{position:sticky;top:0;z-index:1;background:var(--bg);min-height:58px;border-bottom:1px solid var(--line);padding:6px 0}
@container rr (max-width:739px){.rr7 .rrSplit.hasPanel{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) 38%}.rr7 .rrSplit>.side{border-left:0;border-top:1px solid var(--line);padding:0 12px 12px}.rr7 .rrPanelTitle{min-height:42px}}
@container rrChat (max-width:480px){.rr7 .rrSized>.scroll>.flow,.rr7 .rrSized>.dock>.flow{width:calc(100% - 20px)}}
@container rr (max-width:760px){.rr7 .rail{position:absolute;inset:0 auto 0 0;width:min(310px,100%);box-shadow:8px 0 30px color-mix(in srgb,var(--ink) 8%,transparent)}.rr7 .fold{display:inline-flex}.rr7 .wide{display:none}.rr7 .bar{padding:8px;gap:2px}.rr7 .scroll{padding:16px 10px}.rr7 .dock{padding:6px 8px 10px}.rr7 .compose{padding:8px}.rr7 .msg{gap:7px}.rr7 .copy{font-size:14px}.rr7 .ava{width:27px;height:27px}.rr7 .compose select{max-width:110px}}
.rr7 .roster{display:grid;grid-template-columns:repeat(auto-fill,minmax(66px,1fr));gap:14px 6px;padding:14px 0}.rr7 .tile{display:flex;align-items:center;flex-direction:column;gap:3px;overflow:hidden}.rr7 button.face{padding:0;border:none;border-radius:12px}.rr7 .face .ava,.rr7 button.tileAdd{height:46px;width:46px;border-radius:12px;font-size:20px;font-weight:600}.rr7 button.tileAdd{border:1px dashed var(--line);font-weight:400;color:var(--dim)}.rr7 .tile .caption{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;width:100%;border:0;text-align:center;padding:1px 3px;color:var(--dim);font-size:12px}.rr7 .groupBlock{padding:10px 0;border-top:1px solid var(--line)}.rr7 .settingRow{justify-content:space-between;width:100%;padding:11px 3px;border:none;gap:10px;border-radius:6px}.rr7 .settingRow>span:first-child{flex:none}.rr7 .settingRow small{max-width:65%}.rr7 .gridWrap{max-width:640px;margin:0 auto}.rr7 .memberSearch{background:var(--tint);border:1px solid var(--line);font-size:13px}.rr7 .compose .draft{min-height:54px;max-height:28vh;field-sizing:content;resize:none;line-height:1.65;font-size:15px}.rr7 .compose:focus-within{border-color:color-mix(in srgb,var(--ink) 25%,var(--line))}.rr7 .compose .toolbar{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.rr7 .toolbar select{width:auto;max-width:155px;border:0;padding:5px;font-size:13px}.rr7 .toolbar .modelName{max-width:180px}.rr7 .emptyPeople{justify-content:center;gap:12px}.rr7 .emptyPeople .tile{width:68px}.rr7 .groupEmpty{text-align:center;align-items:center}.rr7 .groupEmpty .row{justify-content:center}.rr7 .flow .msg .face{align-self:flex-start}.rr7 .flow .msg .face .ava{width:34px;height:34px;font-size:15px}.rr7 .staged{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px}.rr7 .staged img{height:54px;width:54px;object-fit:cover;border-radius:9px}.rr7 .staged button{max-width:180px}.rr7 .staged span{max-width:118px}
.rr7 .fold{display:inline-flex}
.rr7 button.soft{background:var(--wash);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 28%,var(--line));font-weight:500}
.rr7 button.soft:not(:disabled):hover{background:color-mix(in srgb,var(--accent) 16%,var(--bg));border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}
.rr7 .badge{display:inline-flex;align-items:center;font-size:11px;line-height:1.4;padding:2px 7px;border-radius:999px;background:var(--tint);color:var(--dim);border:1px solid var(--line);white-space:nowrap}
.rr7 .choiceCard{cursor:pointer;transition:border-color .15s,background .15s}
.rr7 .choiceCard:hover{border-color:color-mix(in srgb,var(--accent) 45%,var(--line));background:color-mix(in srgb,var(--accent) 4%,var(--bg))}
.rr7 .choiceCard.sel{border-color:var(--accent);background:var(--wash);box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 28%,transparent)}
.rr7 .rrFailureCard{margin:6px 0 4px;padding:12px 13px;border:1px solid color-mix(in srgb,var(--warn) 34%,var(--line));border-radius:12px;background:color-mix(in srgb,var(--warn) 5%,var(--bg));display:flex;flex-direction:column;gap:8px}
.rr7 .rrFailureCard.active{border-color:color-mix(in srgb,var(--warn) 55%,var(--line));background:color-mix(in srgb,var(--warn) 7%,var(--bg))}
.rr7 .rrFailureBadge{background:color-mix(in srgb,var(--warn) 14%,var(--bg));color:var(--warn);border-color:color-mix(in srgb,var(--warn) 35%,var(--line));font-weight:500}
.rr7 .rrFailureResolved{background:var(--wash);color:var(--accent);border-color:color-mix(in srgb,var(--accent) 30%,var(--line))}
.rr7 .rrFailureSummary{font-size:13.5px;line-height:1.6;color:var(--ink)}
.rr7 .rrFailureMeta{font-size:12px;color:var(--dim)}
.rr7 .rrFailureQuote{padding:8px 10px;border-left:2px solid var(--line);background:var(--tint);border-radius:0 8px 8px 0;font-size:12.5px;line-height:1.5;color:var(--dim);white-space:pre-wrap;overflow-wrap:anywhere}
.rr7 .rrFailureRaw pre{margin:6px 0 0;padding:8px 10px;border-radius:8px;background:var(--tint);border:1px solid var(--line);font-size:11.5px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dim);max-height:180px;overflow:auto}
.rr7 .rrFailureActions{gap:6px;padding-top:2px}
.rr7 .rrFailureSwitch{padding:10px 11px;border:1px solid var(--line);border-radius:10px;background:var(--bg)}
.rr7 .rrJobsDock{border:1px solid var(--line);border-radius:11px;background:var(--tint);overflow:hidden}
.rr7 .rrJobsDockHead{display:flex;align-items:center;gap:6px;padding:5px 9px;min-width:0}
.rr7 .rrJobsDockHead button.rrJobsSummary{justify-content:flex-start;text-align:left;min-width:0;padding:4px 4px;font-size:13px}
.rr7 .rrJobsDockBody{border-top:1px solid var(--line);padding:8px 10px;max-height:min(38vh,340px);overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:9px;background:var(--bg)}
.rr7 .rrJobsSection{display:flex;flex-direction:column;gap:6px}
.rr7 .rrJobsSectionHead{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--dim)}
.rr7 .rrJobList{display:flex;flex-direction:column;gap:6px;max-height:240px;overflow-y:auto;overscroll-behavior:contain;padding-right:2px}
.rr7 .rrWatchItem{border:1px solid var(--line);border-radius:9px;padding:7px 9px;background:var(--bg);display:flex;flex-direction:column;gap:4px}
.rr7 .rrJobItem{border:1px solid var(--line);border-radius:10px;background:var(--bg);overflow:hidden;flex-shrink:0}
.rr7 .rrJobHead{width:100%;display:flex;align-items:center;justify-content:flex-start;gap:7px;padding:7px 9px;border:0;border-radius:0;text-align:left;min-width:0}
.rr7 .rrJobHead .ava{width:22px;height:22px;border-radius:6px;font-size:11px;flex:none}
.rr7 .rrJobDot{width:8px;height:8px;border-radius:999px;flex:none;background:var(--dim)}
.rr7 .compose :is(.staged,.chips){max-height:24vh;overflow:auto}
.rr7 .compose .rrSendChoices{display:flex;flex-wrap:wrap;gap:2px 16px;padding:2px 7px;color:var(--dim);font-size:13px}
.rr7 .rrSendChoices label{display:inline-flex;align-items:center;gap:5px;min-height:24px;cursor:pointer;white-space:nowrap}
.rr7 .rrSendChoices input[type=checkbox]{margin:0;padding:0;width:14px;height:14px;accent-color:var(--accent);cursor:inherit}
.rr7 .rrSendChoices label:has(:checked){color:var(--accent)}
.rr7 .rrSendChoices label:has(:disabled){opacity:.55;cursor:default}
.rr7 .staged:has(>.rrPathRef){padding:2px 6px;gap:4px 8px}
.rr7 .staged .rrPathRef{display:inline-flex;align-items:center;gap:4px;position:relative;min-width:0;box-sizing:border-box;max-width:min(100%,260px);padding-right:20px;color:var(--accent);font-size:14px;line-height:22px}
.rr7 .staged .rrPathRef>svg{flex:none}
.rr7 .staged .rrPathRef>.cut{min-width:0;max-width:220px}
.rr7 .staged .rrPathRef>button.bare{position:absolute;right:0;top:50%;transform:translateY(-50%);padding:2px;background:var(--bg);color:var(--accent);opacity:0;pointer-events:none}
.rr7 .staged .rrPathRef:is(:hover,:focus-within)>button.bare{opacity:1;pointer-events:auto}
@media(hover:none){.rr7 .staged .rrPathRef>button.bare{position:static;transform:none;opacity:1;pointer-events:auto}}
.rr7 .rrJobDot.running{background:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 22%,transparent)}
.rr7 .rrJobDot.completed{background:var(--dsw-alias-state-success-primary)}
.rr7 .rrJobDot.failed,.rr7 .rrJobDot.killed{background:var(--warn)}
.rr7 .rrJobMeta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;color:var(--dim)}
.rr7 .rrJobBody{border-top:1px solid var(--line);padding:8px 10px;display:flex;flex-direction:column;gap:7px;background:color-mix(in srgb,var(--tint) 55%,var(--bg))}
.rr7 .rrJobCmd{padding:6px 8px;border-radius:7px;background:var(--tint);border:1px solid var(--line);font:12px/1.45 monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:84px;overflow:auto;color:var(--ink)}
.rr7 .rrJobLog{margin:0;padding:7px 9px;border-radius:7px;background:var(--bg);border:1px solid var(--line);font:11.5px/1.45 monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:190px;overflow:auto;color:var(--ink)}
.rr7 .rrJobTime{font-size:11.5px;color:var(--dim);white-space:nowrap;flex:none;font-variant-numeric:tabular-nums}
/* Align ask_user_question with DSH QuestionComposer: take over the composer seat, cap card at min(60vh,520px), single inner body scroll, collapsible to header strip */
.rr7 .dock:has(.rrAskHost:not(.rrAskMinimized)){display:flex;flex-direction:column;max-height:calc(100% - 64px);overflow:hidden;padding-top:6px}
.rr7 .dock:has(.rrAskHost:not(.rrAskMinimized))>.flow{display:flex;flex-direction:column;gap:8px;flex:0 1 auto;min-height:0;max-height:100%;overflow:hidden}
.rr7 .dock:has(.rrAskHost:not(.rrAskMinimized))>.flow>*{flex-shrink:0}
.rr7 .dock:has(.rrAskHost:not(.rrAskMinimized))>.flow>.rrAskHost{flex:0 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.rr7 .dock:has(.rrAskHost:not(.rrAskMinimized))>.flow>.compose{display:none}
.rr7 .dock:has(.rrAskHost:not(.rrAskMinimized)) .rrProgress{margin-bottom:0}
.rr7 .dock:has(.rrAskHost.rrAskMinimized)>.flow>.rrAskHost{margin-bottom:8px}
.rr7 .rrAskTabs{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:6px;flex-shrink:0}
.rr7 .rrAskTabs button{font-size:12px;padding:4px 9px;border-radius:999px}
.rr7 .rrAskCard{display:flex;flex-direction:column;width:100%;min-height:0;flex:0 1 auto;max-height:min(60vh,520px);padding:0 0 10px;border:1px solid var(--dsw-alias-border-l2-darkmode-thin,var(--line));border-radius:var(--dsw-radius-xl,16px);background:var(--dsw-specific-input-major,var(--bg));box-shadow:var(--dsw-elevation-panel,0 4px 20px color-mix(in srgb,var(--ink) 10%,transparent));color:var(--dsw-alias-label-primary,var(--ink));overflow:hidden}
.rr7 .rrAskCardMin{max-height:none;padding-bottom:0}
.rr7 .rrAskHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-shrink:0;padding:14px 16px 0 20px}
.rr7 .rrAskCardMin .rrAskHead{align-items:center;padding:10px 14px 10px 18px}
.rr7 .rrAskHeading{flex:1;min-width:0}
.rr7 .rrAskEyebrow{color:var(--dsw-alias-label-tertiary,var(--dim));font-size:12px;line-height:16px;margin-bottom:2px}
.rr7 .rrAskCardMin .rrAskEyebrow{margin-bottom:1px}
.rr7 .rrAskHeadActions{display:flex;align-items:center;gap:4px;flex-shrink:0;margin-left:auto;flex-wrap:wrap;justify-content:flex-end}
.rr7 .rrAskForm{display:flex;flex-direction:column;min-height:0;flex:0 1 auto;overflow:hidden}
.rr7 .rrAskBody{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-gutter:stable}
.rr7 .rrAskTitle{margin:4px 20px 0;font-size:15.5px;line-height:22px;font-weight:500;color:var(--ink);white-space:pre-wrap;overflow-wrap:anywhere;flex-shrink:0}
.rr7 .rrAskCardMin .rrAskTitle{margin:0;font-size:14px;line-height:20px}
.rr7 .rrAskTitleClamp{display:-webkit-box;-webkit-line-clamp:1;-webkit-box-orient:vertical;overflow:hidden}
.rr7 .rrAskOptions{display:flex;flex-direction:column;gap:2px;margin:8px 0 0;padding:4px 12px}
.rr7 .rrAskOption{display:flex;align-items:flex-start;justify-content:flex-start;gap:8px;width:100%;min-width:0;min-height:40px;padding:8px 12px 8px 8px;border:1px solid transparent;border-radius:var(--dsw-radius-md,10px);background:transparent;text-align:left;white-space:normal}
.rr7 .rrAskOption:not(:disabled):hover{background:var(--dsw-alias-interactive-bg-hover)}
.rr7 .rrAskOption.sel{background:var(--dsw-alias-interactive-bg-hover,var(--wash));border-color:var(--dsw-alias-border-l2,var(--line));color:var(--ink)}
.rr7 .rrAskNum{display:grid;place-items:center;flex:0 0 20px;width:20px;height:20px;margin-top:1px;border-radius:var(--dsw-radius-xs,4px);background:var(--dsw-alias-bg-module-platform,var(--tint));color:var(--dsw-alias-label-secondary,var(--dim));font-size:12px;font-weight:500;line-height:18px}
.rr7 .rrAskCheck{display:grid;place-items:center;flex:0 0 18px;width:18px;height:18px;margin-top:2px;border-radius:var(--dsw-radius-xs,4px);border:1px solid var(--dsw-alias-border-l4,var(--line));background:transparent;font-size:12px;line-height:1;color:var(--dsw-alias-label-primary-foreground,#fff)}
.rr7 .rrAskCheck.checked{border-color:var(--dsw-alias-label-primary,var(--accent));background:var(--dsw-alias-label-primary,var(--accent))}
.rr7 .rrAskOptText{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.rr7 .rrAskOptLabel{font-size:14px;line-height:20px;font-weight:500;color:var(--ink);overflow-wrap:anywhere}
.rr7 .rrAskOptDesc{font-size:12.5px;line-height:18px;color:var(--dim);overflow-wrap:anywhere}
.rr7 .rrAskCustomRow{display:flex;align-items:center;gap:8px;min-height:40px;padding:4px 8px;border:1px solid transparent;border-radius:var(--dsw-radius-md,10px)}
.rr7 .rrAskCustomRow:focus-within,.rr7 .rrAskCustomRow.filled{background:var(--dsw-alias-interactive-bg-hover,var(--tint));border-color:var(--dsw-alias-border-l2,var(--line))}
.rr7 .rrAskCustomRow .rrAskInput{flex:1;width:auto;min-width:0;border:0;outline:0;background:transparent;padding:4px 2px;font-size:13.5px}
.rr7 .rrAskCustomRow .rrAskInput:focus-visible{outline:none}
.rr7 .rrAskFoot{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-shrink:0;margin-top:8px;padding:0 18px 0 16px}
.rr7 .rrAskPager{display:flex;align-items:center;gap:4px;flex-shrink:0}
.rr7 .rrAskProgress{padding:0 4px;color:var(--dim);font-size:13px;font-weight:500;white-space:nowrap}
.rr7 .rrAskFeedback{flex:1;min-width:0;min-height:16px;color:var(--warn);font-size:12px;line-height:16px;text-align:right}
.rr7 .rrAskFootActions{display:flex;align-items:center;gap:8px;flex-shrink:0}
.rr7 .rrAskQ{display:flex;flex-direction:column;gap:6px;padding:8px 0}
@media (max-width:720px){.rr7 .rrAskHead{padding:10px 12px 0 14px}.rr7 .rrAskTitle{margin:4px 14px 0;font-size:14.5px;line-height:20px}.rr7 .rrAskOptions{padding:4px 8px}.rr7 .rrAskOption,.rr7 .rrAskCustomRow{padding:7px 6px}.rr7 .rrAskFoot{padding:0 12px}}
`;
    const CLIENT_API_VERSION = 3;
    const ANCHOR_PREFIX = 'relay-room-nav-';
    const DM_PREFIX = 'relay-dm-';
    const isRoom = id => /^relay-room-nav-[0-9a-f-]{36}$/i.test(id || '');
    const DM_RE = /^relay-dm-([a-f0-9-]{36})-[a-f0-9-]{36}-\d+-(?:main|side2?)$/i;
    const isDmId = id => typeof id === 'string' && DM_RE.test(id);
    const dmRoomId = id => (typeof id === 'string' ? DM_RE.exec(id)?.[1] : null) || null;
    const iconPaths = {
      group:'M3 18l1-4a7 7 0 1 1 4 3z M14 19a6 6 0 0 0 4 .2l3 1-1-3a6 6 0 0 0-.4-7 M8 10h.1m3.5 0h.1',
      createGroup:'M3 18l1-4a7 7 0 1 1 8.5 2.4L8 17z M17 13v8M13 17h8',
      branch:'M6 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4M18 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4M6 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4M6 9v6M18 10a5 5 0 0 1-5 5H8',
      plus:'M5 12h14M12 5v14', menu:'M4 6h16M4 12h16M4 18h16', close:'M6 6l12 12M6 18L18 6',
      settings:'M4 7h4m4 0h8M4 17h8m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
      search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',files:'M3 19V5h7l2 3h9v11z',
      send:'M12 20V4m-7 7 7-7 7 7',refresh:'M20 10a8 8 0 1 0-.7 6M20 5v5h-5',
      goal:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l9-9M17 3h4v4',run:'M3 12h5l3-8 4 16 2-8h4',back:'M15 5l-7 7 7 7',pin:'M7 3h10l-1 8 3 3H5l3-3zM12 14v7'
    };
    const icon = (name='group',size=17) => h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.75,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:iconPaths[name]}));
    const div = (className,...children) => h('div',{className},...children);
    const row = (...nodes) => div('row',...nodes), stack = (...nodes) => div('stack',...nodes), sub = (...nodes) => div('sub',...nodes);
    const grow = () => div('grow'), title = text => h('h3',null,text);
    const btn = (label,onClick,className='',disabled=false,props={}) => h('button',{type:'button',className,onClick,disabled,...props},Array.isArray(label)?React.Children.toArray(label):label);
    const ib = (name,label,fn,cls='bare',disabled=false) => btn(icon(name),fn,cls,disabled,{title:label,'aria-label':label});
    const field = (label,input,hint='') => h('label',{className:'field',...(hint?{title:hint}:{})},label,input);
    const input = (value,fn,placeholder='',opts={}) => h('input',{value:value??'',placeholder,onChange:e=>fn(e.target.value),...opts});
    const area = (value,fn,placeholder='',opts={}) => h('textarea',{value:value??'',placeholder,onChange:e=>fn(e.target.value),...opts});
    const select = (value,choices,fn,name,hint='') => h('select',{value:value??'',onChange:e=>fn(e.target.value),'aria-label':name,title:hint||name},choices.map(([v,l])=>h('option',{key:v,value:v},l)));
    const check = (label,value,set,hint='') => h('label',{className:'check',...(hint?{title:hint}:{})},h('input',{type:'checkbox',checked:!!value,'aria-description':hint||undefined,onChange:e=>set(e.target.checked)}),label);
    const avatar = name => h('span',{className:'ava',style:{'--person':['var(--accent)','var(--dsw-alias-state-success-primary)','var(--dsw-alias-label-primary-bluish)'][(name?.codePointAt(0)||0)%3]}},Array.from(name||'?')[0]);
    function previewFileMode(text,r){
      text=String(text||'');
      if(/纯聊天|随便聊聊|光说思路|不要碰文件|别碰我的东西|不(?:用|要)查文件|只是交流|只聊思路/u.test(text)&&!/(?:看看|检查|读取|审查)(?:一下)?(?:代码|文件|项目|日志)/u.test(text))return 'chat';
      if(/(?:不要|禁止|不得|不允许|不)(?:再)?(?:访问|读取|查看)(?:任何|项目|工作区)*(?:文件|项目目录|工作区)/u.test(text))return 'chat';
      text=text.replace(/(?:不只是|不要只|不能只|不仅仅?|别只)(?=讨论|分析|检查|审查)/gu,'');
      const scopedBan=/(?:不要|别|不能|禁止|不得|不许|无需|不用|不允许|暂不)(?:去|再|实际|直接)?(?:改|修改|更改|改动|编辑|删除|删掉|动|碰|触碰|写入)(?:任何)?(?:其他|其余|无关|多余|原有|已有|既有|外部|别处|历史|测试|数据库|配置|公共|核心|前端|后端|模块|接口|页面|样式|文档|依赖)(?:[\p{L}\p{N}_./-]{0,16})/gu;
      const stripped=text.replace(scopedBan,' ');
      if(/(?:不要|别|不用|禁止|不许|无需|暂不)(?:真的|实际|去|再|直接|任何)*(?:碰|动手|下手|操作|做|改动|写入)|只给(?:我)?建议|只说思路|先聊聊|先商量|暂时不改/u.test(stripped))return 'inspect';
      let checked=stripped;
      if(r?.members){
        const names=new Set(r.members.filter(m=>!m.removed).map(m=>m.handle.toLowerCase()));
        const writers=[...checked.matchAll(/(?:^|[\s,，。；;、])@?([\p{L}\p{N}_-]{1,32}?)\s*(?:负责|来|进行|直接)(?:实际)?(?:修改|实施|实现|修复|改写)/gu)]
          .map(x=>x[1].toLowerCase()).filter(x=>names.has(x));
        if(writers.length)checked=checked.replace(/(^|[\s,，。；;、])@?([\p{L}\p{N}_-]{1,32}?)\s*(?:只|仅)(?:负责)?(?:检查|复查|审查|分析)/gu,
          (all,sep,name)=>names.has(name.toLowerCase())&&writers.some(w=>w!==name.toLowerCase())?sep:all);
      }
      const hasScopedWrite=/(?:修复|修改|改写|实现|重构|更新|补充|可改|只改|仅改|仅修改|只修改|只修复|仅修复)(?!.{0,6}(?:方案|思路|建议|说明))/u.test(checked);
      const globalBan=/只读|read[ -]?only|(?:不要|别|不能|禁止|不得|不许|无需|不用|不允许|暂不)(?:真的|实际|去|再|直接)?(?:改|更改|修改|改动|写|写入|编辑|删除|删掉|动|碰|动手|下手)(?:任何|所有|项目|工作区)?(?:文件|代码|源码|目录|仓库)?(?=$|[\s,，。；;、！!？?）)])|(?:仅|只)(?:进行)?(?:讨论|分析|审查|设计|检查|查看)(?!.{0,12}(?:修复|修改|实现|重构|更新|补充))|(?:do not|don't|no)\s+(?:edit|modif|chang|writ|delet)(?:\s+(?:any|the|files?|code))?\b/iu;
      if(hasScopedWrite&&!globalBan.test(checked))return 'project';
      return /只读|(?:仅|只)(?:进行)?(?:讨论|分析|审查|设计|检查|查看)|(?:不要|不能|无需|禁止|不许|不得|别|不允许|不)(?:再|实际|进行|直接|做|对.{1,12})?(?:改|更改|修改|写|编辑|删除|动|执行|变更|开发)|read[ -]?only|(?:do not|don't|no) (?:edit|modif|chang|writ|delet)/iu.test(checked)?'inspect':'project';
    }
    const toggle = (a,k)=>a.includes(k)?a.filter(v=>v!==k):[...a,k];
    const keyOf = m=>`${m.provider}/${m.model}`;
    const modelLabel=m=>`${m.model} · ${m.provider} · ${m.effort||'默认强度'}`;
    const makeMember = (models,name,source)=>{const model=source||models.find(m=>m.default)||models[0];return {name,provider:model?.provider||'',model:model?.model||'',effort:model?.effort||'',hint:'',participate:true,canWatch:true,autoReply:true,canInvite:true,allowInvites:true,canDirect:true,allowDelegation:true,toolPolicy:'project'}};
    const memberName = list=>Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').find(n=>!list.some(m=>m.name===n))||'AI'+(list.length+1);
    const memberRights=Object.entries({canCreateGoal:'创建群目标',canUpdateGoal:'更新群目标',canPublishNotice:'发布与修改公告',canEditInfo:'编辑主题与描述',canAddMemory:'写入群记忆'});
    const controlHints={
      toolPolicy:'限制该成员最多可使用的工具级别：允许执行（可读写工作区并调用原生工具）、只读检查（仅查看不修改）、仅聊天（禁用文件与原生工具）。实际取群默认、本条与个人三者最严项。',
      participate:'开启：发消息不写 @ 时自动唤醒该成员；关闭：仅在被 @ 点名、@all 或队友邀请时出场，适合按需召唤省额度。',
      canWatch:'允许该成员登记关注（watch）后续发言、文件共享或独立作答结束，触发后自动收到通知。',
      autoReply:'允许该成员被非人类发消息的自动事件唤醒（如队友 @ 邀请、关注触发、成果复查或返工）；关闭后只有你亲自发消息才会唤醒它。',
      allowDelegation:'允许其他成员给它派发正式任务（delegate）或打回返工；总导演/决策者可关闭以避免被反向派活。',
      canInvite:'允许它在发言中 @ 其他成员或调用 invite 拉队友接力发言。',
      allowInvites:'允许其他成员 @ 它或邀请它接力发言；关闭后只能由你亲自点名唤醒。',
      canDirect:'允许它调用 delegate 给其他成员派发任务、要求回传成果，或复查打回返工。',
      muted:'静音后彻底不参与发言（含 @all 与成员邀请），保留在群内与历史记录，随时可取消静音。',
      canCreateGoal:'允许通过 relay goal_set 首次创建本群长期目标（需先开启「群管理总开关」才生效）。',
      canUpdateGoal:'允许修改已有群目标的正文与阶段，并可管理群内后台任务监听（需先开启「群管理总开关」才生效）。',
      canPublishNotice:'允许发布或修改顶部群公告（需先开启「群管理总开关」才生效）。',
      canEditInfo:'允许修改当前讨论主题与群简介（需先开启「群管理总开关」才生效）。',
      canAddMemory:'允许通过 memory_add 将关键结论、规范或待办写入共享群记忆（需先开启「群管理总开关」才生效）。',
      defaultPolicy:'群内新消息默认允许的工具上限；实际权限取群默认、本条上限与成员个人上限三者中最严格项。',
      auto:'控制成员之间互相 @ 或邀请接力的执行方式：自动放行、每次由你确认，或仅限人类亲自召集。',
      allowWatch:'控制成员事件关注和后台监听。关闭会取消现有关注与监听，不会终止独立后台进程。',
      allowDelegate:'群总开关：是否允许成员之间派发正式任务（delegate）并追踪交付。',
      allowReview:'群总开关：是否允许成员提交具名成果（outcome）并进行复查（review）与返工流转。',
      allowMemberManage:'群管理总开关：开启后，成员权限中勾选的群目标、公告、主题与群记忆能力才会生效。',
      background:'开启后，切换到其他会话或离开本群页面时，群内讨论与自动接力仍继续在后台推进。',
      syncMode:'控制每次唤醒成员时如何带入群历史：智能增量跳过已送达记录，最近消息按条数重发，深度回顾按预算尽量回溯。',
      autoRecall:'唤醒成员时自动检索与当前话题相关的早期要求与历史节选，不额外消耗模型调用。',
      autoKnowledge:'唤醒成员时自动附上系统提取的长期结论、决定与冲突待核实项。',
      autoBriefing:'唤醒成员时自动附上该成员上次参与之后的新变化与待办简报。',
      historyIndex:'预算放不下全部历史时，向成员提供未同步消息的编号索引，方便按需查阅原文。',
      liveUpdates:'成员正在长任务执行过程中，同步提示其他成员新发布的公开回复。',
      privateLookup:'允许成员在头像私聊中按权限查询已授权的群记录与群文件。',
      adaptive:'根据成员模型剩余上下文窗口自动缩减每次同步的历史预算，避免超出上下文上限。',
      hidePrivateSessions:'默认隐藏成员私聊会话，避免左侧工作区列表杂乱；取消勾选后可在工作区直接看到全部成员私聊。',
    };
    const pickRights=m=>Object.fromEntries(memberRights.map(([k])=>[k,m[k]!==false]));
    const pickMember = m=>({...pickRights(m),name:m.name.trim(),provider:m.provider,model:m.model,effort:m.effort||'',hint:m.hint||'',agentPreset:m.agentPreset||'',participate:m.participate!==false,canWatch:m.canWatch!==false,autoReply:m.autoReply!==false,canInvite:m.canInvite!==false,allowInvites:m.allowInvites!==false,canDirect:m.canDirect!==false,allowDelegation:m.allowDelegation!==false,toolPolicy:m.toolPolicy||'project'});
    const presetCopy=new Map([
      ['standard',['标准模式','处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。']],
      ['chat',['聊天模式','接近 DeepSeek 网页端的对话体验：按需联网搜索、阅读链接后作答。不读写文件，也不运行命令。']],
      ['ptc',['PTC 模式','包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。']],
      ['minimal',['极简模式','Agent 使用终端和图片读取工具，并支持上下文压缩，适合测试和对比其基础表现。']],
      ['cordis',['创造模式','用对话定制 DSH：让 Agent 编写插件、添加新功能或界面；也能组合工具和提示词，创建自己的模式。']]
    ]);
    function presetText(p){
      const builtIn=presetCopy.get(p.id);
      return {name:builtIn?.[0]||p.name||'自定义模式',description:builtIn?.[1]||p.description||'暂无描述。'};
    }
    function MemberPresetPicker({presets,value,set,branch}){
      const [open,toggleOpen]=state(false);
      const def=presets.find(p=>p.isDefault);
      const selectedId=value||'';
      const options=presets.map(p=>({id:p.id,...presetText(p)}));
      if(branch)options.unshift({id:'',name:'继承来源会话',description:'沿用原对话的模式，不修改来源会话。'});
      else options.unshift({id:'',name:def?`跟随默认（${presetText(def).name}）`:'跟随默认',description:'创建会话时使用 DSH 默认模式；选择具体模式可固定。'});
      const current=options.find(p=>p.id===selectedId);
      const label=current?.name||(value?`${value}（不可用，请重新选择）`:'请选择会话模式');
      const items=options.map(({id,name,description})=>({id,label:h('span',{style:{display:'flex',flexDirection:'column',gap:2,maxWidth:'min(280px, 72vw)',textAlign:'start'}},
        h('span',{style:{fontSize:13,lineHeight:'20px',color:'var(--dsw-alias-label-primary)'}},name),
        h('span',{style:{fontSize:12,lineHeight:'16px',whiteSpace:'normal',overflowWrap:'anywhere',color:'var(--dsw-alias-label-caption)'}},description))}));
      const anchor=btn([h(IconAgentPresetOutlineRegular,{style:{width:16,height:16}}),h('span',{className:'cut'},label),h(IconChevronDownOutlineRegular,{style:{width:14,height:14}})],()=>toggleOpen(v=>!v),'bare',!presets.length,{'aria-label':'会话模式：'+label,'aria-haspopup':'menu','aria-expanded':open});
      return div('field','会话模式',h(Menu,{anchor,items,open,selectedId,align:'start',portal:true,onClose:()=>toggleOpen(false),onSelect:id=>{toggleOpen(false);set(id)}}),
        !presets.length&&sub('未获取到 DSH 预设目录，请重载 Relay Room 后重新打开群管理。'));
    }
    const presetField=(presets,value,set,branch)=>h(MemberPresetPicker,{presets,value,set,branch});
    function editor(models,m,set,bound=false,presets=[],branch=false) {
      const selected=models.find(x=>keyOf(x)===keyOf(m));
      return stack(field('成员名',input(m.name,name=>set({...m,name}),'例如 A')),
        bound?sub('会话模式：'+(m.agentPreset?presetText(presets.find(x=>x.id===m.agentPreset)||{id:m.agentPreset,name:'原会话模式'}).name:'沿用原会话')+' · 已绑定'):presetField(presets,m.agentPreset,agentPreset=>set({...m,agentPreset}),branch),
        !bound&&field('初始模型',select(keyOf(m),[...(!selected?[[keyOf(m),m.model?`${m.model}（当前不可用）`:'请选择模型']]:[]),...models.map(x=>[keyOf(x),`${x.model} · ${x.provider}`])],key=>{const x=models.find(v=>keyOf(v)===key);if(x)set({...m,model:x.model,provider:x.provider,effort:''})},'模型')),
        !bound&&selected?.efforts?.length>0&&field('推理强度',select(m.effort,[['','自动'],...selected.efforts.map(x=>[x,x])],effort=>set({...m,effort}),'推理强度')),
        h('details',null,h('summary',null,'补充提示（可选）'),area(m.hint,hint=>set({...m,hint}),'例如：多用实际案例说明')));
    }
    function Dialog({question,finish}) {
      const node=ref(null);
      const [choice,setChoice]=state(()=>question.choices?.[0]?.value??'');
      effect(()=>{const box=node.current;box.showModal();return ()=>box.close()},[]);
      if(question.choices){
        const picked=question.choices.find(c=>c.value===choice)||question.choices[0];
        return h('dialog',{ref:node,onCancel:e=>{e.preventDefault();finish(null)},'aria-label':question.title},
          stack(
            title(question.title),
            question.detail&&div('',question.detail),
            stack(...question.choices.map(c=>h('label',{key:c.value,className:'slab choiceCard'+(choice===c.value?' sel':'')},
              h('div',{className:'line',style:{alignItems:'flex-start'}},h('input',{type:'radio',name:'rr-dialog-choice',checked:choice===c.value,onChange:()=>setChoice(c.value),style:{marginTop:3}}),
                div('grow',h('strong',null,c.label),c.detail&&sub(c.detail)))))),
            row(grow(),btn('取消',()=>finish(null)),btn(picked?.confirmLabel||'确认',()=>finish(choice),picked?.danger?'solid danger':'solid'))));
      }
      return h('dialog',{ref:node,onCancel:e=>{e.preventDefault();finish(false)},'aria-label':question.title},stack(title(question.title),div('',question.detail),row(grow(),btn('取消',()=>finish(false)),btn('确认',()=>finish(true),'solid'))));
    }
    return {
      inject:['slots','locale','sidebarRightTabs','sidebarRight','contextMenus','uiWorkspace','sessions','workspaces'],
      apply(ctx) {
        // --- client/runtime.js ---
        const labelsByLanguage={
          zh:{code:{copyLabel:'复制',copiedLabel:'已复制',toolbarLabels:{codeLabel:'代码',wrapLabel:'自动换行',unwrapLabel:'取消换行'}},footnotes:'脚注'},
          en:{code:{copyLabel:'Copy',copiedLabel:'Copied',toolbarLabels:{codeLabel:'Code',wrapLabel:'Wrap lines',unwrapLabel:'Unwrap lines'}},footnotes:'Footnotes'}
        };
        function markdown(text,streaming=false,pathImages){
          const labels=labelsByLanguage[ctx.locale.resolveText({zh:'zh',en:'en'})]||labelsByLanguage.en;
          return div('rrMarkdown',h(MarkdownText,{text:String(text??''),streaming,labels,...(pathImages?{pathImages}:{})}));
        }
        async function rpc(body,signal) {
          const res=await fetch('api/relay-room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
          if(res.status===413)throw Error('本次请求（含编码后的附件）超过 DSH 网关请求体大小限制 HTTP 413，请分批发送或改用文件路径引用。');
          const out=await res.json();
          const mismatch=out.apiVersion!=null&&out.apiVersion!==CLIENT_API_VERSION;
          if(!res.ok||out.error){
            const msg=out.error||String(res.status);
            throw Error(mismatch||(/1 至 128 个字符/.test(msg)&&!body?.opId)?`${msg}（前端与后端插件版本不一致，请重载 Relay Room 插件或重启 DSH）`:msg);
          }
          return out.value;
        }
        function base64ToBlob(base64,type){
          const bin=atob(base64),len=bin.length,bytes=new Uint8Array(len);
          for(let i=0;i<len;i++)bytes[i]=bin.charCodeAt(i);
          return new Blob([bytes],{type});
        }
        function blobToBase64(blob){
          return new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onerror=reader.onabort=()=>reject(Error('图片编码失败'));
            reader.onload=()=>resolve(String(reader.result||'').split(',')[1]||'');
            reader.readAsDataURL(blob);
          });
        }
        const ChatImage=memo(function ChatImage({workspaceId,roomId,sessionId,seq,offset,id,alt,share}){
          const [image,set]=state(null),[error,fail]=state(false),[attempt,retry]=state(0),dialog=ref(null),holder=ref(null);
          const [visible,setVisible]=state(()=>typeof IntersectionObserver==='undefined');
          effect(()=>{
            if(visible||!holder.current||typeof IntersectionObserver==='undefined')return;
            const obs=new IntersectionObserver(entries=>{
              if(entries.some(e=>e.isIntersecting)){setVisible(true);obs.disconnect()}
            },{rootMargin:'600px 0px'});
            obs.observe(holder.current);
            return ()=>obs.disconnect();
          },[visible]);
          effect(()=>{
            if(!visible)return;
            let active=true,blobUrl='';
            rpc({workspaceId,roomId,sessionId,action:sessionId?'memberImage':id?'download':'generatedImage',seq,offset,id}).then(item=>{
              if(!active)return;
              const type=item.mediaType||'image/'+item.name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg');
              if(!/^image\/(png|jpeg|webp|gif)$/.test(type))throw Error('图片类型不可用');
              const blob=base64ToBlob(item.base64,type);
              blobUrl=URL.createObjectURL(blob);
              set({src:blobUrl,blob,name:item.name});
            }).catch(()=>{if(active)fail(true)});
            return ()=>{active=false;if(blobUrl)URL.revokeObjectURL(blobUrl)};
          },[workspaceId,roomId,sessionId,seq,offset,id,attempt,visible]);
          if(error)return row(sub(alt+' · 图片不可用或已移动'),btn('重试',()=>{set(null);fail(false);retry(n=>n+1)},'bare'));
          if(!image)return h('div',{ref:holder,style:{marginBlock:8}},sub(alt+(visible?' · 加载图片…':' · 滚动到附近时加载图片')));
          return h('div',{ref:holder,style:{marginBlock:8}},
            h('button',{type:'button',className:'bare',style:{display:'block',maxWidth:'100%',border:0,background:'transparent',padding:0,cursor:'zoom-in'},title:'查看原图',onClick:()=>dialog.current.showModal()},
              h('img',{src:image.src,alt,loading:'lazy',decoding:'async',onError:()=>fail(true),style:{display:'block',maxWidth:'100%',maxHeight:'min(55vh,440px)',borderRadius:10}})),
            h('dialog',{ref:dialog,'aria-label':alt,style:{width:'fit-content',maxWidth:'94vw',maxHeight:'94vh',padding:12},onClick:e=>{if(e.target===dialog.current)dialog.current.close()}},
              h('img',{src:image.src,alt,style:{display:'block',maxWidth:'88vw',maxHeight:'78vh',objectFit:'contain'}}),
              row(sub(alt),grow(),share&&!id&&btn('分享至群文件',async()=>{dialog.current.close();try{share(image.name,await blobToBase64(image.blob))}catch{}},'bare accent'),h('a',{href:image.src,download:image.name},'保存原图'),btn('关闭',()=>dialog.current.close(),'bare'))));
        });
        function* localImages(text){
          for(const match of text.matchAll(/```[\s\S]*?(?:```|$)|`[^`\n]*`|!\[([^\]\n]*)\]\((?:<([^<>\r\n]+?\.(?:png|jpe?g|webp|gif))>|((?!https?:|data:|blob:)[^\s()\r\n]+?\.(?:png|jpe?g|webp|gif)))\)/gi)){
            if(match[1]!==undefined)yield match;
          }
        }
        const normImageUrl=u=>{
          let s=String(u||'').trim().replace(/^<|>$/g,'');
          try{s=decodeURIComponent(s)}catch{}
          return s.replace(/^file:\/\/\/?/i,'').replace(/\\/g,'/').replace(/^(?:\.\/)+/,'').toLowerCase();
        };
        const resolveFiles=(r,files)=>rpc({action:'resolveReferences',workspaceId:r.workspaceId,roomId:r.id,items:files.map(({name,size,lastModified})=>({name,size,lastModified}))});
        const referenceNotice='图片按 DSH 限制校验；加密文档副本单份最多 8 MiB。工作区路径仅引用原件，移动或删除后链接失效。';
        const isImageFile=f=>/^image\//i.test(f.type)||/\.(png|jpe?g|webp|gif)$/i.test(f.name);
        const documentCopy=f=>!isImageFile(f)&&f.size<=8*1024*1024&&/\.(pdf|xlsx|csv|txt|md)$/i.test(f.name);
        // Resolve while the native drop still owns the File objects. Never infer a host path from a filename.
        function draftFiles(files,items){
          const entries=Array.from(items||[]).filter(item=>item.kind==='file');
          return Array.from(files,(file,i)=>{
            const directory=entries[i]?.webkitGetAsEntry?.()?.isDirectory===true;
            if(!directory&&(/^(image\/(png|jpeg|webp|gif))$/i.test(file.type)||/\.(png|jpe?g|webp|gif)$/i.test(file.name)))return file;
            const path=globalThis.__DSH_HOST_PATHS__?.pathFor?.(file);
            if(!path){
              if(directory)throw Error('无法获取文件夹路径，请在 DSH 桌面端拖入本地文件夹。');
              if(!documentCopy(file))throw Error(`无法取得「${file.name}」的本机路径，请在桌面端拖入，或从群文件分享工作区相对路径。`);
              return file;
            }
            if(!/^(?:[a-z]:[\\/]|\/|\\\\)/i.test(path)||/["\r\n\0]/.test(path))throw Error('无法引用此路径，请检查文件名。');
            return {hostPath:path,name:file.name,directory};
          });
        }
        function withDraftPaths(text,queued){
          const refs=queued.filter(f=>f.hostPath).map(f=>'@"'+f.hostPath+'"');
          return refs.length?[text,refs.join(' ')].filter(Boolean).join('\n'):text;
        }
        function readImageFile(file,kind='image'){
          return new Promise((resolve,reject)=>{
            if(!file.size&&kind==='image')return reject(Error(`图片「${file.name}」为空`));
            if(kind==='document'&&file.size>8*1024*1024)return reject(Error(`文档「${file.name}」超过群聊单份加密副本上限 8 MiB，请改用路径引用`));
            const reader=new FileReader();
            reader.onerror=reader.onabort=()=>reject(Error('附件读取失败，请重新粘贴或选择'));
            reader.onload=()=>resolve({kind,name:file.name,base64:reader.result.split(',')[1]});
            reader.readAsDataURL(file);
          });
        }
        let desktopFiles;
        ctx.inject(['remote','remote.desktopFiles'],child=>{
          desktopFiles=child.remote.desktopFiles;
          child.effect(()=>()=>{desktopFiles=undefined});
        });
        const referencePath=(r,f)=>rpc({action:'referencePath',workspaceId:r.workspaceId,roomId:r.id,id:f.id});
        const revealReference=async(r,f)=>{
          const path=await referencePath(r,f);
          if(!desktopFiles)throw Error('当前宿主不支持打开文件位置');
          const result=await desktopFiles.open({path,action:'reveal'},new AbortController().signal);
          if(!result.ok)throw Error('无法打开文件位置，请检查原文件和桌面权限');
        };
        let menuRequest=0;
        const fileMenu=(sessionId,resolvePath)=>async e=>{
          e.preventDefault();e.stopPropagation();
          const request=++menuRequest,node=e.currentTarget,point={x:e.clientX,y:e.clientY};
          if(!point.x&&!point.y){const rect=node.getBoundingClientRect();point.x=rect.left;point.y=rect.bottom}
          try{
            if(!sessionId)throw Error('请先将群聊绑定到工作区会话');
            const path=await resolvePath();
            if(request===menuRequest&&node.isConnected)ctx.contextMenus.open({kind:'file',value:{sessionId,path}},point);
          }catch(err){ctx.contextMenus.notify(err.message||'文件不可用')}
        };
        function ReferenceCard({room:r,file:f,panel=false}){
          const [error,setError]=state('');
          const preview=async()=>{
            setError('');
            try{
              const file=await referencePath(r,f);
              if(!r.anchorId)throw Error('请先将群聊绑定到工作区会话');
              const path=file.replace(/\\/g,'/').split('/').map(x=>encodeURIComponent(x).replace(/%3A/gi,':')).join('/');
              await ctx.sidebarRight.openResource(`dsh-resource://file/session/${encodeURIComponent(r.anchorId)}/${path}`);
            }catch(e){setError(e.message||'原文件不可用，请重新分享')}
          };
          const folder=f.path.split(/[\\/]/).slice(0,-1).join('/')||'工作区根目录';
          return h('div',{className:'rrReference',onContextMenu:panel?undefined:fileMenu(r.anchorId,()=>referencePath(r,f))},btn(h(Fragment,null,h('span',{className:'rrDocIcon'},FileTypeIcon?h(FileTypeIcon,{path:f.path,size:20}):icon('files')),
            h('span',{className:'rrDocBody'},h('span',{className:'cut'},f.name),h('small',{className:'cut'},folder))),preview,'rrFileLink',false,{title:'预览原文件 · '+f.path,'aria-label':'预览 '+f.path}),error&&sub(error));
        }
        function TurnFiles({message,workspaceId,roomId,anchorId}){
          const {output,turn,seq}=message,{sessionId,changeSeq,files}=output;
          const [error,setError]=state(''),[busy,setBusy]=state(false),[expanded,expand]=state(false);
          const lang=(zh,en)=>ctx.locale.resolveText({zh,en});
          const verify=index=>rpc({action:'verifyOutput',workspaceId,roomId,seq,index});
          const coords=n=>new URLSearchParams({sessionId,seq:String(n)});
          const act=(index,fn)=>async()=>{
            if(busy)return;
            setBusy(true);setError('');
            try{const verified=await verify(index);await fn(verified)}
            catch(err){setError(err?.message||lang('无法打开，请核对原文件及成员会话是否仍可用。','Check whether the original file and member session are still available.'))}
            finally{setBusy(false)}
          };
          const viewSid=encodeURIComponent(anchorId||sessionId),glyph=path=>h('span',{className:'rrDocIcon'},FileTypeIcon?h(FileTypeIcon,{path,size:20}):icon('files'));
          const body=(name,info)=>h('span',{className:'rrDocBody'},h('span',{className:'cut'},name),h('small',{className:'cut'},info));
          const encodePath=p=>p.replace(/\\/g,'/').split('/').map(x=>encodeURIComponent(x).replace(/%3A/gi,':')).join('/');
          const documentCard=(f,i)=>{
            const name=f.path.split(/[\\/]/).pop();
            const open=reveal=>act(i,async verified=>{
              const filePath=verified?.path||f.path;
              if(verified?.mode!=='fallback'){
                const params=coords(f.seq);params.set('index',String(f.index));if(reveal)params.set('action','reveal');
                const res=await fetch('api/present.open?'+params,{method:'POST'});
                if(res.ok)return;
                throw Error(res.status===422?'宿主不支持此打开方式':'原生交付文件打开失败，请核对原件或重试');
              }
              if(!desktopFiles)throw Error(lang('当前宿主不支持打开本地文件','Host desktop file opener is unavailable'));
              const result=await desktopFiles.open({path:filePath,...(reveal?{action:'reveal'}:{})},new AbortController().signal);
              if(!result?.ok)throw Error(lang('无法打开原文件，请核对文件位置与桌面权限','Could not open the original file'));
            });
            return h('div',{key:f.seq+':'+f.index,className:'rrCard',onContextMenu:fileMenu(anchorId||sessionId,async()=>{const v=await verify(i);return v?.path||f.path})},
              btn(h(Fragment,null,glyph(f.path),body(name,f.description||name.split('.').pop().toUpperCase())),act(i,verified=>ctx.sidebarRight.openResource(`dsh-resource://file/session/${viewSid}/${encodePath(verified?.path||f.path)}`)),'rrPreview',busy,{title:f.path,'aria-label':lang('预览 ','Preview ')+name}),
              ib('files',lang('打开所在目录','Show in folder'),open(true),'rrOpen',busy),
              btn('↗',open(false),'rrOpen',busy,{title:lang('用默认应用打开','Open with default application'),'aria-label':lang('打开 ','Open ')+name}));
          };
          return div('rrResults',changeSeq!=null&&h(ChangeCard,{address:changeAddress({workspaceId,roomId,seq,sessionId,changeSeq,turn:output.changeTurn??turn}),anchorId,saved:output.changeSummary,versions:message.versions}),
            files.length>0&&div('rrDocuments',...files.slice(0,expanded?files.length:4).map(documentCard)),
            files.length>4&&btn(expanded?lang('收起','Collapse'):lang(`全部 ${files.length} 个文件`,`All ${files.length} files`),()=>expand(!expanded),'bare'),
            error&&h('small',{role:'status',className:'danger'},error));
        }
        const ReplyMarkdown=memo(function ReplyMarkdown({text,workspaceId,roomId,seq,share}){
          const rawText=String(text??'');
          const found=useMemo(()=>[...localImages(rawText)].map(m=>({offset:m.index,alt:m[1]||'图片',url:(m[2]??m[3]??'').trim()})),[rawText]);
          const sig=useMemo(()=>found.map(x=>`${x.offset}:${x.url}`).join('|'),[found]);
          const [visible,setVisible]=state(()=>!found.length||typeof IntersectionObserver==='undefined');
          const [loaded,setLoaded]=state(()=>({byUrl:new Map(),bySrc:new Map(),failed:[],pending:found.length>0}));
          const [attempt,retry]=state(0),[zoom,setZoom]=state(null),dialog=ref(null),holder=ref(null);
          effect(()=>{
            if(!found.length||visible||!holder.current||typeof IntersectionObserver==='undefined')return;
            const obs=new IntersectionObserver(entries=>{
              if(entries.some(e=>e.isIntersecting)){setVisible(true);obs.disconnect()}
            },{rootMargin:'600px 0px'});
            obs.observe(holder.current);
            return ()=>obs.disconnect();
          },[found.length,visible]);
          effect(()=>{
            if(!found.length){setLoaded({byUrl:new Map(),bySrc:new Map(),failed:[],pending:false});return}
            if(!visible)return;
            let active=true;
            const createdUrls=[];
            setLoaded(old=>old.pending&&!old.failed.length?old:{...old,pending:true,failed:[]});
            Promise.all(found.map(async item=>{
              try{
                const res=await rpc({workspaceId,roomId,seq,offset:item.offset,action:'generatedImage'});
                const type=res.mediaType||'image/'+res.name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg');
                if(!/^image\/(png|jpeg|webp|gif)$/.test(type))throw Error('图片类型不可用');
                const blob=base64ToBlob(res.base64,type);
                const blobUrl=URL.createObjectURL(blob);
                createdUrls.push(blobUrl);
                return {ok:true,item,src:blobUrl,blob,name:res.name};
              }catch{
                return {ok:false,item};
              }
            })).then(results=>{
              if(!active){for(const u of createdUrls)URL.revokeObjectURL(u);return}
              const byUrl=new Map(),bySrc=new Map(),failed=[];
              for(const r of results){
                if(r.ok){
                  const entry={src:r.src,blob:r.blob,name:r.name,alt:r.item.alt};
                  const unescaped=r.item.url.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g,'$1');
                  byUrl.set(r.item.url,entry);
                  byUrl.set(normImageUrl(r.item.url),entry);
                  byUrl.set(unescaped,entry);
                  byUrl.set(normImageUrl(unescaped),entry);
                  bySrc.set(r.src,entry);
                }else failed.push(r.item.alt);
              }
              setLoaded({byUrl,bySrc,failed,pending:false});
            });
            return ()=>{active=false;for(const u of createdUrls)URL.revokeObjectURL(u)};
          },[workspaceId,roomId,seq,sig,attempt,visible]);
          effect(()=>{
            if(zoom&&dialog.current&&!dialog.current.open)dialog.current.showModal();
          },[zoom]);
          const pathImages=useMemo(()=>found.length?{resolve:url=>(loaded.byUrl.get(url)||loaded.byUrl.get(normImageUrl(url)))?.src}:undefined,[found.length,loaded.byUrl]);
          const labels=labelsByLanguage[ctx.locale.resolveText({zh:'zh',en:'en'})]||labelsByLanguage.en;
          return h(Fragment,null,
            h('div',{ref:holder,className:'rrMarkdown',onClick:e=>{
              const img=e.target?.closest?.('img');
              if(!img||img.closest('button'))return;
              const src=img.getAttribute('src');
              const entry=src&&loaded.bySrc.get(src);
              if(entry){e.preventDefault();setZoom(entry)}
            }},h(MarkdownText,{text:rawText,streaming:false,labels,...(pathImages?{pathImages}:{})})),
            visible&&loaded.pending&&found.length>0&&sub('加载图片中…'),
            visible&&!loaded.pending&&loaded.failed.length>0&&row(sub(`${loaded.failed.join('、')} · 图片不可用或已移动`),btn('重试',()=>retry(n=>n+1),'bare')),
            zoom&&h('dialog',{ref:dialog,'aria-label':zoom.alt,style:{width:'fit-content',maxWidth:'94vw',maxHeight:'94vh',padding:12},onClose:()=>setZoom(null),onClick:e=>{if(e.target===dialog.current)dialog.current.close()}},
              h('img',{src:zoom.src,alt:zoom.alt,style:{display:'block',maxWidth:'88vw',maxHeight:'78vh',objectFit:'contain'}}),
              row(sub(zoom.alt),grow(),share&&btn('分享至群文件',async()=>{dialog.current?.close();try{share(zoom.name,await blobToBase64(zoom.blob))}catch{}},'bare accent'),h('a',{href:zoom.src,download:zoom.name},'保存原图'),btn('关闭',()=>dialog.current?.close(),'bare'))));
        });
        function replyBody(text,props){
          return h(ReplyMarkdown,{text,...props});
        }
        const HistoryRail=memo(function HistoryRail({list,scroll,find,limit}){
          const turns=useMemo(()=>list.filter(m=>m.author==='user'),[list]);
          const turnsRef=ref(turns);turnsRef.current=turns;
          const [current,setCurrent]=state(0),[expanded,expand]=state(false),menu=ref(null);
          const count=turns.length,last=list.at(-1)?.seq;
          effect(()=>{
            const node=scroll.current;if(!node||!count)return;
            let frame=0;
            const measure=()=>{
              frame=0;
              const top=node.getBoundingClientRect().top+Math.min(110,node.clientHeight*.25);
              let seq=last;
              if(node.scrollHeight-node.scrollTop-node.clientHeight>24){
                const rows=node.querySelectorAll('article[data-seq]');
                let a=0,b=rows.length;
                while(a<b){const i=(a+b)>>1;if(rows[i].getBoundingClientRect().top<=top)a=i+1;else b=i}
                seq=Number(rows[Math.max(0,a-1)]?.dataset.seq)||last;
              }
              setCurrent(Math.max(0,turnsRef.current.findLastIndex(x=>x.seq<=seq)));
            };
            const update=()=>{if(!frame)frame=requestAnimationFrame(measure)};
            update();node.addEventListener('scroll',update);window.addEventListener('resize',update);
            return ()=>{node.removeEventListener('scroll',update);window.removeEventListener('resize',update);cancelAnimationFrame(frame)};
          },[count,last,limit]);
          effect(()=>{if(expanded){const el=menu.current?.querySelector('[aria-current=true]');if(el)menu.current.scrollTop=el.offsetTop-menu.current.clientHeight/2}},[expanded]);
          if(!count)return null;
          const selected=Math.min(current,count-1),size=Math.min(42,count),index=Math.round(selected*(size-1)/Math.max(1,count-1));
          return h('nav',{className:'rrHistory','aria-label':'对话历史',onMouseEnter:()=>expand(true),onMouseLeave:()=>expand(false),onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))expand(false)},onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();expand(false)}}},
            btn(Array.from({length:size},(_,i)=>h('i',{key:i,className:i===index?'current':''})),()=>expand(true),'ticks',false,{'aria-label':`对话历史，第 ${selected+1} / ${count} 条`,'aria-expanded':expanded}),
            expanded&&h('div',{className:'historyList',ref:menu},sub(`对话历史 · ${count} 条提问与补充`),...turns.map((x,i)=>btn(h(Fragment,null,h('small',null,`#${x.seq} · ${time(x.at)}`),h('span',null,x.text||'附件')),()=>{expand(false);find(x.seq)},'bare',false,{key:x.seq,'aria-current':i===selected,title:x.text.slice(0,300)}))));
        });
        function ChatColumn({children}){
          return h('div',{className:'column rrSized'},children);
        }
        // The native right dock only exists for the foreground Conversation.
        const managerKind='relay-room-manager', managerId=panel+'/manager';
        const managerTitle=()=>ctx.locale.resolveText({zh:'群聊管理',en:'Manage group chats'});
        ctx.effect(()=>ctx.sidebarRightTabs.register({
          id:managerId,kind:managerKind,title:managerTitle,
          guide:[{id:'manage',order:55,title:managerTitle,
            description:()=>ctx.locale.resolveText({zh:'新建群聊，管理成员、权限与资料',en:'Create groups and manage members, permissions and files'}),
            icon:()=>icon('group',18)}]
        }),'relay-room: manager and guide card');
        ctx.effect(()=>ctx.slots.inject('sidebar.right.pane.tab',()=>ctx.slots.register(
          {name:'sidebar.right.pane.tab',key:managerId},
          ({sessionId})=>h(Manager,{key:sessionId,sessionId})
        )),'relay-room: session management tab');
        function openManager(sessionId){
          const mounted=ctx.sidebarRight.mounted.getSnapshot();
          if(!mounted || (sessionId && mounted!==sessionId))return false;
          try{ctx.sidebarRight.openTab(managerKind);return true}
          catch(error){console.warn('Relay Room: right dock not ready',error);return false}
        }
        const label=()=>ctx.locale.resolveText({zh:'AI 群聊',en:'AI group chat'});
        const links=new Set(), drafts=new Map(), seen=new Map();
        const destinations=new Map();let navigation=0;
        const mount=ctx.sidebarRight.mounted;
        async function go(next){
          const ticket=++navigation;
          if(next.sessionId && next.sessionId!==mount.getSnapshot())await ctx.uiWorkspace.openSession(next.sessionId);
          else if(!next.sessionId && next.workspaceId && !mount.getSnapshot())await ctx.uiWorkspace.openWorkspace(next.workspaceId);
          for(let i=0;i<90 && navigation===ticket;i++){
            await new Promise(requestAnimationFrame);
            const id=mount.getSnapshot();if(!id || (next.sessionId && next.sessionId!==id))continue;
            destinations.set(id,next);
            if(openManager(id)){links.forEach(fn=>fn(id,next));return}
          }
        }
        // Filter rows only. Never open, archive or mark a Session read to change visibility.
        const visibility=new Map(),releasedSessions=new Set();
        // The host combines independent providers and exposes no action filter.
        // Keep the original session handler; never reuse it for a room anchor.
        const sessionDelete=item=>/^(删除会话|Delete session|Delete conversation|Удалить сессию)$/iu.test(item.textContent.trim().replace(/(?:…|\.\.\.)$/,'').trim());
        const singleMove=item=>/^(移动到工作区|移至工作区|Move to workspace|Move session to workspace|Переместить в рабочую область)(?:…|\.\.\.)?$/iu.test(item.textContent.trim());
        const managedSession=id=>isRoom(id)||(id?.startsWith(DM_PREFIX)&&!releasedSessions.has(id));
        const sessionTarget=()=>{
          const t=ctx.contextMenus.active.getSnapshot();
          return ['session','sessionHeader'].includes(t?.kind)?t.value?.sessionId:null;
        };
        for(const target of ['session','sessionHeader'])ctx.effect(()=>ctx.contextMenus.register({
          id:panel+'.delete.'+target,target,order:700,
          resolve:({sessionId})=>isRoom(sessionId)?[{
            id:'relay-room-delete',label:ctx.locale.resolveText({zh:'删除群聊',en:'Delete group chat'}),
            danger:true,afterContent:true,separatorBefore:true,icon:{key:'relay-room.delete'},
            failureLabel:'无法打开群聊解散确认',run:()=>go({sessionId,dissolve:true})
          }]:[]
        }));
        ctx.effect(()=>ctx.slots.inject('contextMenu.icon',()=>ctx.slots.register({name:'contextMenu.icon',key:'relay-room.delete'},()=>
          h('svg',{width:15,height:15,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeLinecap:'round','aria-hidden':true},h('path',{d:'M2 4h12M6 4V2h4v2M4 4l.6 10h6.8L12 4M7 7v4m2-4v4'})))));
        ctx.effect(()=>{
          const hidden=new Map();
          const restore=node=>{node.style.display=hidden.get(node);hidden.delete(node)};
          function sync(){
            const sid=sessionTarget(),next=new Set();
            if(sid)for(const menu of document.querySelectorAll('[data-context-menu][role="menu"]:not([aria-hidden="true"]):not([data-menu-phase="dismiss"]):not([data-menu-phase="replace"])')){
              const buttons=[...menu.querySelectorAll('button[role="menuitem"]')];
              if(managedSession(sid))for(const button of buttons.filter(singleMove))next.add(button);
              const rows=buttons.filter(sessionDelete);
              const keep=isRoom(sid)?null:rows.find(x=>!x.matches(':disabled,[aria-disabled="true"]'))||rows[0];
              for(const item of rows)if(item!==keep){
                next.add(item);
                const prev=item.previousElementSibling;
                if(prev?.getAttribute('role')==='separator')next.add(prev);
              }
            }
            for(const node of hidden.keys())if(!next.has(node))restore(node);
            for(const node of next)if(!hidden.has(node)){hidden.set(node,node.style.display);node.style.display='none'}
          }
          const observer=new MutationObserver(sync);
          function watch(){
            observer.disconnect();
            if(sessionTarget())observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['disabled','aria-disabled','aria-hidden','data-menu-phase']});
            sync();
          }
          const unsubscribe=ctx.contextMenus.active.subscribe(watch);watch();
          function redirect(e){
            const sid=sessionTarget();
            if(!managedSession(sid))return;
            if(e.type==='keydown'&&(!['Enter',' '].includes(e.key)||e.isComposing))return;
            const item=e.target?.closest?.('[role="menuitem"]');
            if(!item?.closest('[data-context-menu]')||item.matches(':disabled,[aria-disabled="true"]'))return;
            if(singleMove(item)){
              e.preventDefault();e.stopImmediatePropagation();ctx.contextMenus.close();
              ctx.contextMenus.notify?.(isRoom(sid)?'请使用「移动整个群聊」迁移群聊与关联会话':'群成员私聊随群聊整体迁移，请从群聊入口选择「移动整个群聊」');
              return;
            }
            if(!isRoom(sid)||!sessionDelete(item))return;
            e.preventDefault();e.stopImmediatePropagation();ctx.contextMenus.close();
            go({sessionId:sid,dissolve:true}).catch(err=>ctx.contextMenus.notify(err.message));
          }
          const types=['click','keydown'];
          for(const type of types)window.addEventListener(type,redirect,true);
          return ()=>{unsubscribe();observer.disconnect();for(const node of hidden.keys())restore(node);for(const type of types)window.removeEventListener(type,redirect,true)};
        },'relay-room: workspace delete redirects to disband preview');
        const events=new Map(),pendingActions=new Map();
        const dmPending=new Map();
        async function sessionsApi(path,body){
          const res=await fetch('session-manager/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
          const data=await res.json().catch(()=>null);
          if(!res.ok||!data?.ok)throw Error(data?.error||'会话管理插件不可用，未能完成解散');
          return data.result;
        }
        async function privateChat(room,m,fail){
          if(!m||m.removed||room.archived)return;
          if(dmPending.has(m.id))return;
          const start=mount.getSnapshot(),ticket=++navigation;
          dmPending.set(m.id,true);
          try{
            const {sessionId}=await rpc({action:'privateSession',workspaceId:room.workspaceId,roomId:room.id,id:m.id});
            await ctx.sessions.refresh();
            if(ticket===navigation&&start===mount.getSnapshot())ctx.uiWorkspace.openSession(sessionId);
          }catch(err){fail(err.message)}finally{dmPending.delete(m.id)}
        }
        const face=(r,m,fail,view)=>btn(avatar(m.name),()=>privateChat(r,m,fail),'face',m.removed||r.archived,{title:`与 ${m.name} 私聊 · 右键查看成员设置与历史`,'aria-label':`与 ${m.name} 私聊`,onContextMenu:e=>{e.preventDefault();e.stopPropagation();view('member',m)}});
        async function enter(room,action){
          const id=room.anchorId;
          if(!id)throw Error(room.linkError||'群聊入口尚未创建');
          if(!ctx.sessions.list.getSnapshot().byId[id]||ctx.sessions.list.getSnapshot().byId[id].blank)await ctx.sessions.refresh();
          if(!ctx.sessions.list.getSnapshot().byId[id])throw Error('工作区会话尚未同步，请刷新后重新打开');
          if(action)pendingActions.set(id,action);
          if(mount.getSnapshot()!==id)ctx.uiWorkspace.openSession(id);
          if(events.has(id)&&pendingActions.has(id)){events.get(id)(pendingActions.get(id));pendingActions.delete(id)}
        }
        const cleanNick=(list,raw)=>{
          const cleaned=String(raw||'').replace(/[^\p{L}\p{N}_-]+/gu,'').slice(0,24);
          const base=cleaned&&!/^(all|user|system)$/i.test(cleaned)?cleaned:memberName(list);
          const taken=n=>list.some(m=>(m.handle||m.name||'').toLowerCase()===n.toLowerCase());
          if(!taken(base))return base;
          for(let i=2;i<100;i++){const s='_'+i,c=base.slice(0,32-s.length)+s;if(!taken(c))return c}
          return memberName(list);
        };
        let menuSnap={workspaces:[],version:0,at:0},catalogInflight=null;
        const menuSubs=new Set(),watchers=new Map(),catalogListeners=new Set();
        const menuStore={getSnapshot:()=>menuSnap,subscribe(fn){menuSubs.add(fn);return ()=>menuSubs.delete(fn)}};
        function publishMenu(workspaces){
          if(!Array.isArray(workspaces))return;
          menuSnap={workspaces,version:menuSnap.version+1,at:Date.now()};
          for(const fn of menuSubs)fn();
        }
        async function refreshCatalog(force=false){
          if(!force&&catalogInflight)return catalogInflight;
          const task=rpc({action:'catalog'}).then(data=>{
            const workspaces=data?.workspaces||[];
            syncVisibility(workspaces.flatMap(w=>w.rooms),data?.releasedSessions);
            publishMenu(workspaces);
            for(const notify of catalogListeners)notify(data);
            return menuSnap;
          }).catch(()=>menuSnap).finally(()=>{if(catalogInflight===task)catalogInflight=null});
          catalogInflight=task;return task;
        }
        const refreshMenu=refreshCatalog;
        for(const [key,glyph] of [['relay-room.group','group'],['relay-room.create','createGroup'],['relay-room.branch','branch'],['relay-room.manage','settings']]){
          ctx.effect(()=>ctx.slots.inject('contextMenu.icon',()=>ctx.slots.register({name:'contextMenu.icon',key},()=>icon(glyph,15))),'relay-room: menu icon '+key);
        }
        async function ensureWorkspaceEnabled(workspaceId){
          let list=menuStore.getSnapshot().workspaces;
          if(!list.length)list=(await refreshCatalog()).workspaces;
          const w=list.find(x=>x.id===workspaceId);
          if(w&&!w.enabled){
            await rpc({action:'enable',workspaceId,enabled:true});
            await refreshCatalog(true);
          }
        }
        async function openCreateWorkspace(workspaceId){
          await ensureWorkspaceEnabled(workspaceId);
          await go({workspaceId,create:true});
        }
        async function openCreateFromBranch(sessionId){
          const wsItems=ctx.workspaces.list.getSnapshot().items;
          const targetWsId=wsItems.find(x=>x.sessionIds?.includes(sessionId))?.workspaceId||menuStore.getSnapshot().workspaces[0]?.id||wsItems[0]?.workspaceId;
          if(!targetWsId)throw Error('请先在 DSH 中添加工作区');
          await ensureWorkspaceEnabled(targetWsId);
          await go({workspaceId:targetWsId,sessionId,create:true,importBranch:sessionId});
        }
        async function openImportToRoom(sessionId){
          const wsItems=ctx.workspaces.list.getSnapshot().items;
          const targetWsId=wsItems.find(x=>x.sessionIds?.includes(sessionId))?.workspaceId||menuStore.getSnapshot().workspaces[0]?.id||wsItems[0]?.workspaceId;
          await go({workspaceId:targetWsId,sessionId,importToRoom:sessionId});
        }
        async function quickImportBranch(workspaceId,room,sourceSessionId,customName='',agentPreset=''){
          try{
            const res=await rpc({action:'quickImport',workspaceId,roomId:room.id,sourceSessionId,agentPreset,...(customName.trim()?{name:customName.trim()}:{}),opId:newKey()});
            await Promise.allSettled([ctx.sessions.refresh(),refreshCatalog(true)]);
            const name=res?.member?.name||'分支成员';
            ctx.contextMenus.notify(`已将对话分支作为成员「${name}」导入「${room.name}」`,true,{
              label:'打开群聊',
              failureLabel:'打开群聊失败',
              run:()=>enter(res?.room||room),
            });
            return res;
          }catch(err){
            ctx.contextMenus.notify(err?.message||`导入分支到「${room.name}」失败`,false);
            throw err;
          }
        }
        function roomsForImport(sourceWsId){
          const list=menuStore.getSnapshot().workspaces.filter(w=>w.enabled);
          const rows=[];
          for(const w of list){
            for(const r of w.rooms||[]){
              if(r.archived)continue;
              rows.push({ws:w,room:r,crossWorkspace:Boolean(sourceWsId&&w.id!==sourceWsId)});
            }
          }
          return rows.sort((a,b)=>Number(a.crossWorkspace)-Number(b.crossWorkspace)||Number(!!b.room.pinned)-Number(!!a.room.pinned));
        }
        async function ensureMenuFresh(signal){
          if(menuSnap.version===0){
            await Promise.race([refreshCatalog(),new Promise(ok=>signal?.addEventListener('abort',ok,{once:true}))]);
          }else if(Date.now()-menuSnap.at>4000){
            void refreshCatalog();
          }
        }
        ctx.effect(()=>ctx.contextMenus.register({
          id:panel+'.workspace',target:'workspace',order:340,
          observe:()=>[menuStore,ctx.workspaces.list],
          resolve:async({workspaceId},signal)=>{
            await ensureMenuFresh(signal);
            return [
              {id:'relay-room-create',label:ctx.locale.resolveText({zh:'新建群聊',en:'New group chat'}),icon:{key:'relay-room.create'},failureLabel:'无法打开新建群聊',run:()=>openCreateWorkspace(workspaceId)},
              {id:'relay-room-manage',label:ctx.locale.resolveText({zh:'管理群聊',en:'Manage group chats'}),icon:{key:'relay-room.manage'},failureLabel:'无法打开群聊管理',run:()=>go({workspaceId})},
            ];
          },
        }));
        for(const target of ['session','sessionHeader'])ctx.effect(()=>ctx.contextMenus.register({
          id:panel+'.'+target,target,order:340,
          observe:()=>[menuStore,ctx.workspaces.list,ctx.sessions.list],
          resolve:async({sessionId},signal)=>{
            if(!sessionId)return [];
            if(isRoom(sessionId)){
              await ensureMenuFresh(signal);
              const source=menuSnap.workspaces.find(w=>w.rooms.some(r=>r.anchorId===sessionId));
              const targets=menuSnap.workspaces.filter(w=>w.id!==source?.id&&!w.error&&w.path);
              const result=[{id:'relay-room-manage',label:ctx.locale.resolveText({zh:'管理群聊',en:'Manage group chat'}),icon:{key:'relay-room.manage'},failureLabel:'无法打开群聊管理',run:()=>go({sessionId})}];
              if(source&&targets.length)result.push({id:'relay-room-move',label:'移动整个群聊',icon:{key:'relay-room.branch'},children:targets.map(w=>({id:'move-'+w.id,label:w.title||w.path,failureLabel:'无法打开迁移确认',run:()=>go({sessionId,moveTarget:w.id})}))});
              return result;
            }
            if(sessionId.startsWith(DM_PREFIX)&&!releasedSessions.has(sessionId)){
              return [{id:'relay-room-manage',label:label()+' · 群聊管理',icon:{key:'relay-room.group'},failureLabel:'无法打开群聊管理',run:()=>go({sessionId})}];
            }
            const row=ctx.sessions.list.getSnapshot().byId[sessionId];
            if(row?.origin==='subagent'||row?.origin==='side')return [];
            await ensureMenuFresh(signal);
            const unavailable=Boolean(row?.blank||row?.archived);
            return [{
              id:'relay-room',
              label:label(),
              icon:{key:'relay-room.group'},
              children:[
                {id:'create-from-branch',label:unavailable?'新建群聊（当前对话暂无已完成内容）':'新建群聊（导入当前对话分支）',icon:{key:'relay-room.create'},disabled:unavailable,failureLabel:'无法新建群聊并导入分支',run:()=>openCreateFromBranch(sessionId)},
                {id:'import-to-room',label:unavailable?'导入分支到已有群聊（当前对话暂无已完成内容）':'导入分支到已有群聊…',icon:{key:'relay-room.branch'},disabled:unavailable,failureLabel:'无法打开目标群聊选择',run:()=>openImportToRoom(sessionId)},
                {id:'manage',label:'打开群聊管理',icon:{key:'relay-room.manage'},separatorBefore:true,failureLabel:'无法打开群聊管理',run:()=>go({sessionId})},
              ],
            }];
          },
        }));
        const register=(slot,opts,view)=>ctx.slots.inject(slot,()=>ctx.slots.register({name:slot,...opts},view));
        // Native tools can create the first room without mounting any room UI.
        ctx.effect(()=>{
          let timer,disposed=false,running=false,known=new Set(),lastStamp='',retryAt=0,delay=0;
          void refreshCatalog();
          async function poll(){
            if(disposed||running||document.hidden)return;
            clearTimeout(timer);running=true;
            let interval=2500;
            try{
              const index=await rpc({action:'roomIndex'});
              if(disposed)return;
              const activeSet=new Set(index.active),anchors=index.anchors.filter(isRoom);
              for(const [notify,id] of watchers)notify(activeSet.has(id));
              if(activeSet.size&&watchers.size)interval=900;
              const added=anchors.some(id=>!known.has(id));
              const changed=added||known.size!==anchors.length||(index.stamp!=null&&index.stamp!==lastStamp);
              if(changed){
                known=new Set(anchors);
                if(index.stamp!=null)lastStamp=index.stamp;
                void refreshCatalog(true);
              }
              const missing=()=>{
                const rows=ctx.sessions.list.getSnapshot().byId;
                return anchors.some(id=>!rows[id]||rows[id].blank);
              };
              if(!missing()){delay=retryAt=0;return}
              if(!added&&Date.now()<retryAt)return;
              delay=Math.min(60000,delay?delay*2:1000);retryAt=Date.now()+delay;
              await ctx.sessions.refresh();
              if(!disposed&&missing())interval=delay;
            }catch{interval=5000}
            finally{running=false;if(!disposed&&!document.hidden)timer=setTimeout(poll,Math.min(interval,5000))}
          }
          function visible(){clearTimeout(timer);if(!document.hidden)poll()}
          document.addEventListener('visibilitychange',visible);poll();
          return ()=>{disposed=true;clearTimeout(timer);document.removeEventListener('visibilitychange',visible)};
        },'relay-room: synchronize native workspace rows');
        function RoomActivity({sessionId}){
          const [working,setWorking]=state(false);
          effect(()=>{
            watchers.set(setWorking,sessionId);
            return ()=>{watchers.delete(setWorking)};
          },[sessionId]);
          return working&&StateDot?h('span',{role:'status',title:'群成员正在工作','aria-label':'群成员正在工作',style:{display:'inline-flex'}},h(StateDot,{state:'ongoing'})):null;
        }
        register('sidebar.session.row.leading',{id:panel+'.activity',order:-100},({sessionId})=>isRoom(sessionId)?h(RoomActivity,{sessionId,key:sessionId}):null);
        // Project only the visible request through DSH's own message renderer.
        // The underlying source stays non-human, including on replay.
        ctx.inject(['uiConversation'],scope=>scope.effect(()=>scope.uiConversation.events.register({
          kind:'relay-room-input',target:'chat',
          match(event){
            if(event.type!=='user/message')return null;
            const source=event.data.source;
            return source?.kind==='relay-room'&&source.form==='relay'&&typeof source.display?.text==='string'
              ?{id:String(event.data.id),role:'start',exclusive:true}:null;
          },
          start(_, {event}){
            const {source,id,content}=event.data,{channel,from,text}=source.display;
            const label=channel==='public'?`群聊 · ${from}`:'私聊';
            return {kind:'user',messageId:id,seq:event.seq,time:event.time,source,
              content:[{type:'text',text:label+'\n'+text},...content.filter(x=>x.type==='image')]};
          },
          update:c=>c.state,
          buildViewNode(c){return c.state?{key:c.key,kind:'user',id:c.id,target:'chat',anchorSeq:c.state.seq,
            location:c.start.location,visibility:'visible',groupTree:'exchange',data:c.state}:null}
        })));
        // Add a sibling to the native reply, never replace its text, actions or tools.
        const imageKind='relay-room-member-image';
        register('conversation.chat.node',{key:imageKind},({node,sessionId})=>{
          if(!sessionId?.startsWith('relay-dm-'))return null;
          return h(Fragment,null,...node.data.images.map(({offset,alt})=>h(ChatImage,{
            key:sessionId+':'+node.data.seq+':'+offset,sessionId,seq:node.data.seq,offset,alt
          })));
        });
        ctx.inject(['uiConversation'],scope=>scope.effect(()=>scope.uiConversation.events.register({
          kind:imageKind,target:'chat',
          match(event){
            if(event.type!=='assistant/message')return null;
            const text=event.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('');
            return text.includes('![')&&/antigravity-cli[\\/]brain[\\/]/i.test(text)?{id:String(event.seq),role:'start'}:null;
          },
          start(_, {event}){
            const text=event.data.message.content.filter(b=>b.type==='text').map(b=>b.text).join('');
            const images=[...localImages(text)].filter(m=>/antigravity-cli[\\/]brain[\\/]/i.test(m[0])).map(m=>({offset:m.index,alt:m[1]||'生成图片'}));
            return {seq:event.seq,images};
          },
          update:c=>c.state,
          buildViewNode(c){return c.state?.images.length?{key:c.key,kind:imageKind,id:c.id,target:'chat',anchorSeq:c.state.seq+0.01,
            location:c.start.location,visibility:'visible',groupTree:'turn',data:c.state}:null}
        })));
        const dmStyle=document.createElement('style');
        function syncVisibility(rooms,released){
          let dirty=false;
          for(const r of rooms||[]){
            if(!/^[a-f0-9-]{36}$/.test(r.id))continue;
            const old=visibility.get(r.id),rev=r.rev??0;
            if(old&&old.rev>=rev)continue;
            const show=(r.settings??r).hidePrivateSessions===false;
            visibility.set(r.id,{rev,show});
            if(show!==!!old?.show)dirty=true;
          }
          for(const id of released||[]){
            if(isDmId(id)&&!releasedSessions.has(id)){
              releasedSessions.add(id);dirty=true;
            }
          }
          if(!dirty&&dmStyle.textContent)return;
          const exceptions=[
            ...[...visibility].filter(([,v])=>v.show).map(([id])=>`[data-row-key^="session:${DM_PREFIX}${id}-"]`),
            ...[...releasedSessions].map(id=>`[data-row-key="session:${id}"]`),
          ];
          dmStyle.textContent=`[role="treeitem"][data-row-key^="session:${DM_PREFIX}"]${exceptions.length?`:not(${exceptions.join(',')})`:''}{display:none!important}`;
        }
        ctx.effect(()=>{
          syncVisibility([]);document.head.appendChild(dmStyle);
          void refreshCatalog();
          return ()=>dmStyle.remove();
        },'relay-room: private session visibility');
        ctx.effect(()=>{
          const style=document.createElement('style');
          style.textContent=`
            .rrChannel{display:inline-flex;align-items:center;gap:4px;white-space:nowrap;flex:none;font:inherit;font-size:12px;line-height:20px;padding:1px 6px;border-radius:6px;background:color-mix(in srgb,currentColor 6%,transparent);-webkit-app-region:no-drag}
            .rrChannel button{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0 2px;border-radius:3px}
            .rrChannel button:hover,.rrChannel button:focus-visible{text-decoration:underline;background:color-mix(in srgb,currentColor 9%,transparent)}
            .rrChannel [aria-current]{font-weight:600}
          `;
          document.head.appendChild(style);
          return ()=>style.remove();
        },'relay-room: channel navigation');
        register('conversation.session.header.actions',{id:panel+'.channel',order:-100},({sessionId})=>{
          if(releasedSessions.has(sessionId))return null;
          const roomId=dmRoomId(sessionId);
          if(!roomId&&!isRoom(sessionId))return null;
          const group=ctx.locale.resolveText({zh:'群聊',en:'Group'});
          const direct=ctx.locale.resolveText({zh:'私聊',en:'Private'});
          const back=ctx.locale.resolveText({zh:'返回所属群聊',en:'Return to group'});
          const current=h('span',{'aria-current':'page'},roomId?direct:group);
          return h('span',{className:'rrChannel'},roomId&&btn('← '+group,e=>{
            e.stopPropagation();
            ++navigation;
            enter({anchorId:ANCHOR_PREFIX+roomId}).catch(err=>ctx.contextMenus.notify(err.message));
          },'',false,{title:back,'aria-label':back}),roomId&&h('span',{'aria-hidden':true,style:{opacity:.45}},'/'),current);
        });
        function MemberHistory({sessionId}){
          const [data,set]=state(null),[error,fail]=state(''),[expanded,toggleOpen]=state(false),[older,prepend]=state([]);
          const scroll=ref(null),follow=ref(true);
          effect(()=>{
            let disposed=false,timer,since;
            async function tick(){
              try{
                const result=await rpc({action:'memberHistory',sessionId,since,includeStatus:true});
                if(disposed)return;
                if(result){since=result.etag;set(result);fail('');prepend([])}
                if(result?.legacy||!result)timer=setTimeout(tick,15000);
              }catch(e){if(!disposed){set(null);fail(e.message)}}
            }
            tick();return ()=>{disposed=true;clearTimeout(timer)}
          },[sessionId]);
          React.useLayoutEffect(()=>{if(scroll.current&&follow.current)scroll.current.scrollTop=scroll.current.scrollHeight},[data,expanded]);
          if(data?.historical)return sub(`历史会话 · 第 ${data.generation} 代。当前成员使用第 ${data.current} 代，此处对话不会转发到群内。`);
          if(!data||!data.legacy)return null;
          const rows=[...older.flatMap(page=>page.rows),...data.rows];
          async function earlier(){
            try{const page=await rpc({action:'memberHistory',sessionId,before:rows[0].seq});
              if(page.etag===data.etag)prepend(prev=>prev.some(p=>p.rows[0]?.seq===page.rows[0]?.seq)?prev:[page,...prev]);
            }catch(e){fail(e.message)}
          }
          return h('section',{'aria-label':'成员群内问答',style:{flex:'0 0 auto',width:'100%',maxWidth:840,margin:'0 auto',padding:'6px 16px',boxSizing:'border-box',borderBottom:'1px solid var(--dsw-alias-border-l1)',color:'var(--dsw-alias-label-primary)',fontSize:14}},
            error&&h('small',{role:'alert',style:{display:'block',opacity:.75}},'群内记录不可用：'+error),
            h('button',{type:'button',onClick:()=>toggleOpen(!expanded),'aria-expanded':expanded,style:{color:'inherit',cursor:'pointer',background:'none',border:0,padding:'7px 0',font:'inherit'}},`${expanded?'▾':'▸'} ${data.room} · 旧版群聊记录`),
            expanded&&h('div',{ref:scroll,onScroll:e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<48},style:{maxHeight:'36vh',overflowY:'auto',overscrollBehavior:'contain',lineHeight:1.65,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},
              (older[0]||data).more&&btn('更早的问答',earlier),
              ...rows.map(x=>h('article',{key:x.seq,style:{margin:'8px 10px 14px 0',padding:'8px 12px',background:x.mine?'var(--dsw-alias-bg-layer-1)':'transparent',borderRadius:12}},
                h('strong',null,x.name),h('small',{style:{opacity:.65}},`  ·  #${x.seq}  ${time(x.at)}`),markdown(x.text),
                x.files.map((f,i)=>h('small',{key:i},'附件：'+f)),x.requests?.map((text,i)=>h('blockquote',{key:i,style:{margin:'6px 0',paddingLeft:12,borderLeft:'2px solid var(--dsw-alias-border-l1)'}},`发给 ${data.name} 的请求：${text}`)))),
              data.live!=null&&h('article',null,data.name+' · 回答中…\n'+data.live)),
            expanded&&h('small',{style:{opacity:.7}},'仅列出升级前的公开记录。新群聊与私聊使用下方同一个原生会话。'));
        }
        // This host exposes the occurrence identity on the conversation body, not
        // the root-scoped frame props. Never infer it from another focused panel.
        register('conversation.hero.frame',{id:panel,order:1,children:{'relay-room.member-composer':{kind:'single',scope:'session'}}},function RoomFrame({children,SessionProvider,renderSlot,useSessionStatus}){
          const marker=ref(null),[id,setId]=state(null);
          React.useLayoutEffect(()=>{
            const body=marker.current?.closest('[data-conversation-content]');if(!body)return;
            const sync=()=>{const sid=body.dataset.conversationSession;setId(body.dataset.conversationVariant==='main'&&(isRoom(sid)||sid?.startsWith('relay-dm-'))?sid:null)};
            sync();const observer=new MutationObserver(sync);observer.observe(body,{attributes:true,attributeFilter:['data-conversation-session','data-conversation-variant']});
            return ()=>observer.disconnect();
          },[]);
          return h(Fragment,null,h('span',{ref:marker,hidden:true}),id?.startsWith('relay-dm-')&&!releasedSessions.has(id)&&h(MemberHistory,{sessionId:id,key:id}),isRoom(id)?h(Manager,{sessionId:id,central:true,key:id,seat:{SessionProvider,renderSlot,useSessionStatus}}):children);
        });
        register('conversation.chat.selection-actions',{id:panel,order:120},({readText,clearSelection,dismiss,sessionId})=>btn(label(),()=>{const text=readText();if(text){clearSelection();dismiss();go({sessionId,quote:text})}},'',false,{title:'把选中文本带入群聊草稿',onMouseDown:e=>e.preventDefault(),style:{font:'inherit',color:'inherit',cursor:'pointer',padding:'2px 6px',background:'transparent',border:0}}));
        const active=r=>['running','waiting','paused','stopping'].includes(r?.run?.status);
        const newKey=()=>crypto.randomUUID();
        const roomStreams=new Map();
        function reuseMessages(prev,next){
          if(!prev||!next?.messages||!prev.messages?.length)return next;
          if(prev.historyEpoch==null||prev.historyEpoch!==next.historyEpoch)return next;
          if(next.messages.length<prev.messages.length)return next;
          for(let i=0;i<prev.messages.length;i++)if(prev.messages[i]?.seq!==next.messages[i]?.seq)return next;
          if(next.messages.length===prev.messages.length)return {...next,messages:prev.messages};
          const merged=prev.messages.slice();
          for(let i=prev.messages.length;i<next.messages.length;i++)merged.push(next.messages[i]);
          return {...next,messages:merged};
        }
        function mergeRoom(prev,next){
          if(!next)return null;
          if(next.delta==='live'){
            if(!prev||prev.rev!==next.rev||prev.historyEpoch!==next.historyEpoch)return null;
            return {...prev,etag:next.etag,historyEpoch:next.historyEpoch,live:next.live,memberJobs:next.memberJobs};
          }
          if(next.delta==='patch'){
            if(!prev||(prev.messages?.length||0)!==next.afterSeq||prev.historyEpoch!==next.historyEpoch)return null;
            const messages=next.messagesAppend.length?[...prev.messages,...next.messagesAppend]:prev.messages;
            const {delta,afterSeq,messagesAppend,...rest}=next;
            return {...rest,messages};
          }
          return reuseMessages(prev,next);
        }
        function publishRoom(workspaceId,roomId,r){
          if(!r||!workspaceId||!roomId)return;
          const entry=roomStreams.get(`${workspaceId}:${roomId}`);
          const resolved=mergeRoom(entry?.room,r);
          if(!resolved)return;
          syncVisibility([resolved]);
          if(resolved.anchorId&&resolved.live)for(const [notify,id] of watchers)if(id===resolved.anchorId)notify(resolved.live.length>0);
          if(!entry||(entry.room&&resolved.rev<entry.room.rev))return;
          entry.room=resolved;
          for(const sub of entry.subs)sub.onRoom(resolved);
          if(entry.timer&&resolved.run?.status==='running')entry.visible();
        }
        function subscribeRoom(workspaceId,roomId,subscriber){
          const key=`${workspaceId}:${roomId}`;
          let entry=roomStreams.get(key);
          if(!entry){
            entry={room:null,subs:new Set(),timer:null,fetching:false,ended:false,visible:null};
            const tick=async()=>{
              if(entry.ended||entry.fetching)return;
              entry.timer=null;
              const locked=[...entry.subs].some(s=>s.locked?.());
              if(!locked&&!document.hidden){
                entry.fetching=true;
                const prev=entry.room;
                try{
                  const query={workspaceId,roomId,action:'get',since:prev?.etag};
                  if(prev&&prev.rev!=null&&prev.historyEpoch!=null){
                    query.knownRev=prev.rev;
                    query.historyEpoch=prev.historyEpoch;
                    query.afterSeq=prev.messages?.length||0;
                  }
                  let next=await rpc(query);
                  if(next&&next.delta&&!mergeRoom(prev,next)){
                    next=await rpc({workspaceId,roomId,action:'get'});
                  }
                  if(!entry.ended&&entry.room===prev&&next)publishRoom(workspaceId,roomId,next);
                }catch(e){
                  if(!entry.ended)for(const s of entry.subs)s.onError?.(e);
                }finally{entry.fetching=false}
              }
              const hasLiveMemberJobs=entry.room?.memberJobs?.some(j=>j.status==='running'||j.status==='stopping');
              if(!entry.ended)entry.timer=setTimeout(tick,active(entry.room)?650:hasLiveMemberJobs?2000:4000);
            };
            entry.visible=()=>{if(!document.hidden&&entry.timer!=null){clearTimeout(entry.timer);tick()}};
            document.addEventListener('visibilitychange',entry.visible);
            roomStreams.set(key,entry);
            tick();
          }
          entry.subs.add(subscriber);
          if(entry.room)subscriber.onRoom(entry.room);
          return ()=>{
            entry.subs.delete(subscriber);
            if(entry.subs.size)return;
            entry.ended=true;
            clearTimeout(entry.timer);
            document.removeEventListener('visibilitychange',entry.visible);
            if(roomStreams.get(key)===entry)roomStreams.delete(key);
          };
        }
        // --- client/changes.js ---
        // DSH ReviewTab reads its dock's Session, not the one encoded in the URI.
        // Keep the dock on the room, but resolve every read against the verified public turn.
        const changeKind='relay-room-changes',changePrefix=`dsh-resource://${changeKind}/`;
        function changeAddress({workspaceId,roomId,seq,sessionId,changeSeq,turn}){
          return changePrefix+[workspaceId,roomId,seq,sessionId,changeSeq,turn].map(encodeURIComponent).join('/');
        }
        function changeSource(address){
          if(!address?.startsWith(changePrefix))return;
          try{
            const parts=address.slice(changePrefix.length).split('/').map(decodeURIComponent);
            const [workspaceId,roomId,seq,sessionId,changeSeq,turn]=parts;
            if(parts.length!==6||!workspaceId||!roomId||!sessionId||![seq,changeSeq,turn].every(x=>/^\d+$/.test(x)&&Number.isSafeInteger(+x))||+turn<1)return;
            return {workspaceId,roomId,seq:+seq,sessionId,changeSeq:+changeSeq,turn:+turn};
          }catch{return undefined}
        }
        async function verifiedChange(address,signal,review=false,diffIndex){
          const source=changeSource(address);
          if(!source)throw Error('无效的改动地址');
          const {workspaceId,roomId,seq,sessionId,changeSeq,turn}=source;
          const v=await rpc({action:'verifyOutput',workspaceId,roomId,seq,review,diffIndex},signal);
          if(v.sessionId!==sessionId||v.changeSeq!==changeSeq||v.turn!==turn)throw Error('成员改动记录不匹配，请刷新群聊并确认插件已重载');
          return {record:v,query:new URLSearchParams({sessionId,seq:String(changeSeq)})};
        }
        async function readChanges(address,signal,index,file){
          const summary=index==null,nativeIndex=file?.index??index;
          const {record,query}=await verifiedChange(address,signal,true,nativeIndex);
          if(record.mode==='missing')return {missing:true};
          if(record.mode==='saved'){
            if(summary)return record.summary;
            if(record.summary.files[index]?.path!==file.path||record.summary.files[index]?.index!==nativeIndex)throw Error('历史差异与所选文件不匹配');
            if(file.binary||file.oversized)return {kind:file.binary?'binary':'oversized'};
            if(record.diff){
              if(record.diff.path!==file.path)throw Error('已保存差异与所选文件不匹配');
              return record.diff;
            }
            try{await verifiedChange(address,signal)}catch{return {missing:true}}
          }
          if(!summary)query.set('index',String(nativeIndex));
          const res=await fetch('api/changes.'+(summary?'summary':'diff')+'?'+query,{signal});
          if(res.status===404)return {missing:true};
          if(!res.ok)throw Error(`无法读取成员${summary?'改动记录':'历史差异'}（${res.status}），请核对原会话与快照`);
          const data=await res.json();
          if(summary){
            if(data.turn!==changeSource(address).turn||!Array.isArray(data.files)||!data.files.every(f=>typeof f.path==='string'))throw Error('改动轮次或文件列表不匹配');
          }else if(data.path?.replaceAll('\\','/')!==file.path.replaceAll('\\','/')||!['text','binary','oversized'].includes(data.kind)||data.kind==='text'&&!Array.isArray(data.hunks))throw Error('历史差异与所选文件不匹配');
          return data;
        }
        function useChangeData(address,index,file,saved){
          const [result,set]=state(null),[attempt,retry]=state(0);
          const key=JSON.stringify([address,index,file?.path,attempt]);
          effect(()=>{
            if(saved)return;
            const c=new AbortController();
            readChanges(address,c.signal,index,file).then(data=>{if(!c.signal.aborted)set({key,data})},err=>{if(!c.signal.aborted)set({key,error:err.message||'读取失败'})});
            return ()=>c.abort();
          },[key,saved]);
          if(saved)return [saved];
          if(result?.key!==key)return [null,sub('正在读取改动…')];
          return result.error?[null,row(sub(result.error),btn('重试',()=>retry(n=>n+1),'bare'))]:[result.data];
        }
        const changeCounts=f=>h('span',{className:'rrCounts'},f.binary?'二进制文件':f.oversized?'文件过大':h(Fragment,null,h('span',{className:'rrPlus'},'+'+f.added),' ',h('span',{className:'rrMinus'},'−'+f.deleted)));
        function changeList(files,expanded){
          return {rows:expanded?files:files.slice(0,4),foldable:files.length>4};
        }
        function ChangeCard({address,anchorId,saved,versions}){
          const [data,status]=useChangeData(address,undefined,undefined,saved),[expanded,expand]=state(false),[error,fail]=state('');
          if(!data)return status;
          if(data.missing)return versions?.length?h('details',null,h('summary',null,`已记录 ${versions.length} 个文件版本 · 历史差异不可用`),...versions.map(v=>sub(v.path))):sub('历史改动快照不可用，可查看本条执行记录');
          const {files,total}=data,single=total===1&&files[0];
          if(!files.length)return null;
          const {rows,foldable}=changeList(files,expanded);
          const open=index=>async()=>{
            fail('');
            try{
              if(anchorId&&ctx.sidebarRight.mounted.getSnapshot()!==anchorId)throw Error('请回到原群聊后打开改动');
              await ctx.sidebarRight.openResource(address,{kind:changeKind,params:{index},destination:'sidebar'});
            }catch(e){fail(e.message||'无法打开改动侧栏')}
          };
          return div('rrChanges',btn(h(Fragment,null,h('span',{className:'rrDocIcon'},FileTypeIcon?h(FileTypeIcon,single?{path:single.path,size:20}:{kind:'code',size:20}):icon('files')),
            h('span',{className:'rrDocBody'},h('span',{className:'cut'},data.partial?`已记录 ${files.length} 个文件的改动（部分）`:single?'已编辑 '+single.path.split(/[\\/]/).pop():`已编辑 ${total} 个文件`),changeCounts(single||data))),open(0),'rrPreview',false,{title:single?single.display:'查看本轮改动'}),
            !single&&div('rrChangeList',...rows.map((f,index)=>btn(h(Fragment,null,h('span',{className:'cut'},f.display),changeCounts(f)),open(index),'bare',false,{key:index,title:f.display})),
              foldable&&btn(h(Fragment,null,expanded?'收起':`全部 ${files.length} 个文件`,h(IconChevronDownOutlineRegular,{style:{transform:expanded?'rotate(180deg)':'none'}})),()=>expand(x=>!x),'bare rrToggle',false,{'aria-expanded':expanded})),
            error&&h('small',{role:'alert'},error));
        }
        function changeRows(hunk,split){
          let a=hunk.oldStart,b=hunk.newStart;
          const rows=[],removed=[],added=[];
          const flush=()=>{for(let i=0;i<Math.max(removed.length,added.length);i++)rows.push([removed[i],added[i]]);removed.length=added.length=0};
          for(const line of hunk.lines){
            const sign=line[0],text=line.slice(1),left=sign==='+'?null:{n:a++,sign,text},right=sign==='-'?null:{n:b++,sign,text};
            if(!split)rows.push([{sign,text,n:`${left?.n??''}  ${right?.n??''}`}]);
            else if(sign==='-')removed.push(left);
            else if(sign==='+')added.push(right);
            else{flush();rows.push([left,right])}
          }
          flush();return rows;
        }
        function ChangeDiff({address,index,file,split,wrap}){
          const [diff,status]=useChangeData(address,index,file);
          if(!diff)return status;
          if(diff.missing)return sub('已保留改动摘要，详细历史差异不可用。');
          if(diff.kind!=='text')return sub(diff.kind==='binary'?'二进制文件，无法显示文本差异':'文件过大，宿主未生成文本差异');
          if(!diff.hunks.length)return sub(!diff.before?'新增空文件':!diff.after?'已删除文件':'没有文本差异');
          return div('rrDiff'+(split?' split':'')+(wrap?' wrap':''),diff.coarse&&sub('宿主提供的是粗略对比'),...diff.hunks.map((chunk,k)=>h(Fragment,{key:k},
            div('rrHunk',`@@ -${chunk.oldStart},${chunk.oldLines} +${chunk.newStart},${chunk.newLines} @@`),
            ...changeRows(chunk,split).map((cells,i)=>h('div',{className:'rrDiffRow',key:i},...cells.map((cell,j)=>h('code',{key:j,'data-sign':cell?.sign},cell&&h(Fragment,null,h('span',null,cell.n),cell.sign+cell.text))))))));
        }
        function ChangeReview({address,initial}){
          const [data,status]=useChangeData(address),[index,choose]=state(initial),[split,toggle]=state(true),[wrap,reflow]=state(false),[error,fail]=state('');
          if(!data)return status;
          if(data.missing)return sub('历史改动快照不可用，请查看原消息的执行记录。');
          const file=data.files[index];
          if(!file)return sub('本轮没有对应文件，请重新选择改动');
          const launch=async reveal=>{
            try{
              fail('');const {query:q}=await verifiedChange(address);q.set('index',String(file.index??index));if(reveal)q.set('action','reveal');
              const res=await fetch('api/changes.open?'+q,{method:'POST'});
              if(res.status===404)throw Error('原生快照已不可用，请在工作区核对原文件位置');
              if(!res.ok)throw Error(`当前文件无法打开（${res.status}），可能已移动或删除`);
            }catch(e){fail(e.message||'打开失败')}
          };
          return h(Fragment,null,row(select(String(index),data.files.map((f,i)=>[String(i),f.display]),v=>{choose(+v);fail('')},'选择改动文件'),changeCounts(file),
            btn(split?'并排':'统一',()=>toggle(x=>!x),'bare',false,{'aria-pressed':split}),btn('换行',()=>reflow(x=>!x),wrap?'sel':'bare',false,{'aria-pressed':wrap}),
            ib('files','打开所在目录',()=>launch(true)),btn('打开原件',()=>launch(false),'bare')),
            error&&sub(error),h(ChangeDiff,{address,index,file,split,wrap,key:index}));
        }
        const changeTab=panel+'/changes';
        ctx.effect(()=>ctx.sidebarRightTabs.register({id:changeTab,kind:changeKind,patterns:[changePrefix+'**'],canOpen:a=>!!changeSource(a),title:a=>`第 ${changeSource(a)?.turn??'—'} 轮改动`}), 'relay-room: member changes');
        register('sidebar.right.pane.tab',{key:changeTab},function ReviewPane({useTabInfo,sessionId}){
          const {tab}=useTabInfo(),address=tab.contentId,source=changeSource(address);
          if(!source||sessionId!==ANCHOR_PREFIX+source.roomId)return sub('请从对应群聊打开改动');
          return div('rr7 rrReview',h('style',null,css),h(ChangeReview,{address,initial:tab.navigation.params?.index??0,key:address+':'+tab.navigation.revision}));
        });
        // --- client/interactions.js ---
        // Render questions from the live carrier, never from tool logs. Other
        // interactions (including approvals) stay in the native composer.
        const noTranscript=()=>null;
        const memberSeat='relay-room.member-composer';
        function memberRequests(r,status){
          if(!r||r.archived||r.dissolving||!status)return [];
          const live=new Set((r.live||[]).filter(x=>x.channel==='public').map(x=>x.id));
          return r.members.filter(m=>{
            if(!live.has(m.id)||m.removed||m.fresh||!isDmId(m.sessionId)||dmRoomId(m.sessionId)!==r.id)return false;
            const pending=status.get(m.sessionId)?.pendingInteraction;
            return pending?.sessionId===m.sessionId&&pending.review===undefined;
          });
        }
        function openMemberTools(sessionId){
          if(!isDmId(sessionId))return;
          const fallback=()=>ctx.uiWorkspace.openSession(sessionId);
          try{
            return Promise.resolve(ctx.sidebarRight.openResource('dsh-resource://subagentchat/session/'+encodeURIComponent(sessionId),{kind:'subagentchat',destination:'sidebar'})).catch(fallback);
          }catch{return fallback()}
        }
        register(memberSeat,{},function NativeComposer({sessionId,useSessionStatus,renderFactorySlot}){
          const pending=useSessionStatus(s=>s.get(sessionId)?.pendingInteraction);
          if(!pending||pending.sessionId!==sessionId||pending.review!==undefined)return null;
          return renderFactorySlot('conversation.content',{variant:'embedded',phase:'active',hero:false,
            onWorkspaceSelected:(id,adopt)=>ctx.uiWorkspace.openWorkspace(id,adopt)},
            {slots:{views:noTranscript},fallback:btn('在原生会话处理',()=>openMemberTools(sessionId))});
        });
        function questionAnswers(questions,drafts){
          return questions.map(({id,options=[]},i)=>{
            const {selected=[],custom=''}=drafts[i]||{};
            return {id,selected:selected.map(label=>{
              const plain=label.replace(/\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/i,'');
              return options.some(o=>o.label===plain)?label:plain;
            }),...(custom.trim()?{custom:custom.trim()}:{})};
          });
        }
        function MemberQuestion({member:m,pending:p,seat,minimized=false,toggleMinimize}){
          const current=seat.useSessionStatus(s=>s.get(p.sessionId)?.pendingInteraction);
          const card=React.useSyncExternalStore(p.subscribe,p.snapshot);
          const [drafts,update]=state([]),[index,setIndex]=state(0),[busy,lock]=state(false),[error,fail]=state('');
          const sent=React.useRef(null);
          effect(()=>()=>p.releaseFocus?.(),[p]);
          effect(()=>{
            if(card.state==='continued'&&sent.current==='waterfall'){
              sent.current=null;lock(false);fail('等待已结束，请重新提交回答。');
            }
          },[card.state,busy]);
          if(current!==p||card.closed||p.review!==undefined)return null;
          const questions=p.questions||[];
          const safeIndex=Math.min(index,Math.max(0,questions.length-1));
          const q=questions[safeIndex];
          if(!q)return null;
          const draft=drafts[safeIndex]||{selected:[],custom:'',skip:false};
          const answered=item=>Boolean(item&&(item.selected?.length>0||item.custom?.trim()));
          const completed=item=>answered(item)||Boolean(item?.skip);
          const change=(i,value)=>{p.engage?.();fail('');update(old=>{const next=old.slice();next[i]=value;return next})};
          const draftAt=(list,i)=>list[i]||{selected:[],custom:'',skip:false};
          async function submitDrafts(values){
            const missing=questions.findIndex((_,i)=>!completed(draftAt(values,i)));
            if(missing>=0){setIndex(missing);fail('请先完成本题或选择跳过。');return}
            const live=p.snapshot();
            if(current!==p||sent.current||live.closed||live.channel==='none')return;
            sent.current=live.channel;lock(true);fail('');
            try{
              await p.answer({answers:questionAnswers(questions,values)});
              if(live.channel==='rpc'){
                try{await p.dismiss?.()}catch{fail('回答已送达，请在原生会话核对。')}
              }
            }catch(e){sent.current=null;lock(false);fail(e.message||'提交失败，请在原生会话中核对。')}
          }
          const isLast=safeIndex>=questions.length-1;
          function continueFlow(){
            if(!answered(draft)){fail('请先选择一个选项或填写自定义回答。');return}
            if(!isLast){setIndex(safeIndex+1);fail('');return}
            void submitDrafts(drafts);
          }
          function skipQuestion(){
            p.engage?.();
            const next=drafts.slice();
            next[safeIndex]={selected:[],custom:'',skip:true};
            update(next);fail('');
            if(!isLast){setIndex(safeIndex+1);return}
            void submitDrafts(next);
          }
          const options=q.options||[];
          const selected=draft.selected||[];
          const custom=draft.custom||'';
          const canSubmit=card.channel!=='none';
          const eyebrow=[m.name,q.header].filter(Boolean).join(' · ');
          const headerEl=h('header',{className:'rrAskHead'},
            h('div',{className:'rrAskHeading'},
              h('div',{className:'rrAskEyebrow'},eyebrow),
              minimized&&h('h2',{className:'rrAskTitle rrAskTitleClamp'},q.question)),
            h('div',{className:'rrAskHeadActions'},
              card.autoReject&&btn(`延长等待（${Math.ceil(card.autoReject.remainingMs/1000)} 秒）`,()=>card.autoReject.hold(),'bare',busy),
              card.countdown&&sub(`剩余 ${Math.ceil(card.countdown.remainingMs/1000)} 秒`),
              btn('查看原生会话',()=>openMemberTools(m.sessionId),'bare accent'),
              toggleMinimize&&btn(minimized?'展开 ▴':'收起 ▾',toggleMinimize,'bare',busy,{
                'aria-expanded':!minimized,
                title:minimized?'展开问题与选项':'最小化问题卡片以查看聊天或发言'
              })));
          return h('section',{
            className:'rrAskCard'+(minimized?' rrAskCardMin':''),
            'aria-label':m.name+' 的待处理交互',
            onMouseMove:card.autoReject?.hold,
            onFocusCapture:card.autoReject?.hold,
            onKeyDownCapture:card.autoReject?.hold,
          },
            headerEl,
            !minimized&&h('div',{className:'rrAskForm',onFocus:()=>p.holdFocus?.(),onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))p.releaseFocus?.()}},
              h('div',{className:'rrAskBody'},
                h('h2',{className:'rrAskTitle'},q.question+(q.multiSelect?'（可多选）':'')),
                h('div',{className:'rrAskOptions'},
                  ...options.map(({label,description},optIndex)=>{
                    const picked=selected.includes(label);
                    return h('button',{
                      key:label,type:'button',className:'rrAskOption'+(picked?' sel':''),disabled:busy,'aria-pressed':picked,
                      onClick:()=>change(safeIndex,q.multiSelect
                        ?{selected:picked?selected.filter(x=>x!==label):[...selected,label],custom,skip:false}
                        :{selected:[label],custom:'',skip:false}),
                    },
                      q.multiSelect
                        ?h('span',{className:'rrAskCheck'+(picked?' checked':''),'aria-hidden':true},picked?'✓':'')
                        :h('span',{className:'rrAskNum','aria-hidden':true},String(optIndex+1)),
                      h('span',{className:'rrAskOptText'},
                        h('span',{className:'rrAskOptLabel'},label),
                        description&&h('span',{className:'sub rrAskOptDesc'},description)));
                  }),
                  h('div',{className:'rrAskCustomRow'+(custom.trim()?' filled':'')},
                    q.multiSelect
                      ?h('span',{className:'rrAskCheck'+(custom.trim()?' checked':''),'aria-hidden':true},custom.trim()?'✓':'')
                      :h('span',{className:'rrAskNum','aria-hidden':true},String(options.length+1)),
                    input(custom,value=>change(safeIndex,{custom:value,selected:q.multiSelect?selected:[],skip:false}),'自定义回答…',{
                      disabled:busy,'aria-label':q.question,className:'rrAskInput',
                      onKeyDown:e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();continueFlow()}}
                    })))),
              h('footer',{className:'rrAskFoot'},
                questions.length>1&&h('div',{className:'rrAskPager'},
                  btn('‹',()=>{setIndex(Math.max(0,safeIndex-1));fail('')},'bare',busy||safeIndex===0,{'aria-label':'上一题'}),
                  h('span',{className:'rrAskProgress'},`${safeIndex+1} / ${questions.length}`),
                  btn('›',()=>{setIndex(Math.min(questions.length-1,safeIndex+1));fail('')},'bare',busy||isLast,{'aria-label':'下一题'})),
                h('div',{className:'rrAskFeedback',role:error?'alert':'status'},
                  error||(!busy&&!canSubmit?'等待原生回答通道，可在原生会话中核对。':'')),
                h('div',{className:'rrAskFootActions'},
                  btn('跳过',skipQuestion,'',busy),
                  btn(busy?'已提交，等待确认…':isLast?'提交回答':'下一步',continueFlow,'solid',busy||!answered(draft)||(isLast&&!canSubmit))))));
        }
        function PendingMember({member:m,seat,pending,minimized=false,toggleMinimize}){
          const [binding,setBinding]=state(null);
          effect(()=>{
            let current=true,handle;
            try{
              handle=ctx.sessions.retain(m.sessionId,{source:'sidebarChat',facets:{conversation:true}});
              handle.ready.then(()=>{if(current)setBinding(handle)},()=>{if(current)setBinding(false)});
            }catch{setBinding(false)}
            return ()=>{current=false;handle?.release()};
          },[m.sessionId]);
          const isQuestion=pending?.kind==='question'&&pending.sessionId===m.sessionId&&pending.questions?.length>0;
          if(isQuestion&&typeof pending.answer==='function'&&typeof pending.snapshot==='function'&&typeof pending.subscribe==='function'){
            return h(MemberQuestion,{key:pending.key,member:m,pending,seat,minimized,toggleMinimize});
          }
          return h('section',{className:'rrAskCard'+(minimized?' rrAskCardMin':''),'aria-label':m.name+' 的待处理交互'},
            h('header',{className:'rrAskHead'},
              h('div',{className:'rrAskHeading'},h('div',{className:'rrAskEyebrow'},m.name+' · '+(isQuestion?'待选择':'待处理'))),
              h('div',{className:'rrAskHeadActions'},
                btn('查看原生会话',()=>openMemberTools(m.sessionId),'bare accent'),
                toggleMinimize&&btn(minimized?'展开 ▴':'收起 ▾',toggleMinimize,'bare',false,{'aria-expanded':!minimized}))),
            !minimized&&(isQuestion?
              h('div',{className:'rrAskForm'},
                h('div',{className:'rrAskBody'},...pending.questions.map(q=>h('div',{key:q.id||q.question,className:'rrAskQ'},h('h2',{className:'rrAskTitle'},q.question),...(q.options||[]).map(o=>sub(o.label))))),
                h('footer',{className:'rrAskFoot'},sub('请在原生会话处理'))):
            binding&&binding.sessionId===m.sessionId&&seat.SessionProvider&&seat.renderSlot?
              h('div',{className:'rrAskBody'},
                h('div',{className:'rrNativeComposer rrMarkdown',style:{height:'min(46vh,360px)',position:'relative'}},
                  h(seat.SessionProvider,{session:binding},seat.renderSlot(memberSeat,{})))):
              h('footer',{className:'rrAskFoot'},sub(binding===null?'正在连接成员会话…':'请在原生会话处理'))));
        }
        function MemberInteractions({room,seat}){
          const status=seat.useSessionStatus(s=>s);
          const members=memberRequests(room,status);
          const [minimized,setMinimized]=state(false);
          const [activeId,setActiveId]=state('');
          effect(()=>{if(!members.length&&minimized)setMinimized(false)},[members.length,minimized]);
          if(!members.length)return null;
          const activeMember=members.find(m=>m.sessionId===activeId)||members[0];
          const isMin=minimized;
          return h('div',{className:'rrAskHost'+(isMin?' rrAskMinimized':'')},
            members.length>1&&h('div',{className:'rrAskTabs',role:'tablist','aria-label':'待处理成员'},
              ...members.map(m=>btn(m.name,()=>setActiveId(m.sessionId),m.sessionId===activeMember.sessionId?'sel':'bare',false,{
                key:m.sessionId,role:'tab','aria-selected':m.sessionId===activeMember.sessionId
              }))),
            h(PendingMember,{
              key:activeMember.sessionId,
              member:activeMember,
              seat,
              pending:status.get(activeMember.sessionId).pendingInteraction,
              minimized:isMin,
              toggleMinimize:()=>setMinimized(v=>!v),
            }));
        }
        // --- client/manager.js ---
        function useMemberModels(room){
          const ids=(room?.members||[]).filter(m=>!m.removed&&!m.fresh&&m.sessionId).map(m=>m.sessionId).join('|');
          const [,redraw]=state(0);
          const projections=()=>ctx.sessions.list.getSnapshot().projectionsBySession;
          const selection=(all,id)=>all[id]?.values?.modelSelection?.next;
          effect(()=>{
            if(!ids)return;
            const keys=ids.split('|');let signature;
            const sync=()=>{
              const all=projections(),next=JSON.stringify(keys.map(id=>{
                const x=selection(all,id);return [all[id]?.values?.agentPreset,x?.provider,x?.model,x?.reasoningEffort];
              }));
              if(next!==signature){signature=next;redraw(n=>n+1)}
            };
            const off=ctx.sessions.list.subscribe(sync);sync();
            for(const id of keys)ctx.sessions.refreshProjections(id).catch(()=>{});
            return off;
          },[ids]);
          if(!ids)return room;
          // Native next selection takes precedence over the last completed turn.
          const all=projections();
          return {...room,members:room.members.map(m=>{
            const x=!m.removed&&!m.fresh&&selection(all,m.sessionId);
            const preset=!m.removed&&!m.fresh&&all[m.sessionId]?.values?.agentPreset;
            const current=typeof preset==='string'&&preset?{...m,agentPreset:preset}:m;
            return x?.provider&&x.model?{...current,provider:x.provider,model:x.model,effort:x.reasoningEffort||''}:current;
          })};
        }
        function Manager({sessionId,central=false,seat}){
          let focus=central?{sessionId}:destinations.get(sessionId)||{sessionId};
          const [intent,setIntent]=state(focus),[catalog,setCatalog]=state(null),[room,setRoom]=state(null);
          const [busy,setBusy]=state(false),lock=ref(false),seq=ref(0),current=ref(null),loadId=ref(0);
          const [error,fail]=state(''),[note,notify]=state(''),[question,ask]=state(null),[source,setSource]=state(null);
          const [rail,showRail]=state(false),[query,setQuery]=state('');
          const [location,setLocation]=state({}),{workspaceId,roomId,creating,importingRoom,templating,preset}=location;
          const all=catalog?.workspaces||[],models=catalog?.models||[],ws=all.find(w=>w.id===workspaceId);
          const warn=e=>fail(e?.message||String(e));
          const confirm=(title,detail)=>new Promise(done=>ask({title,detail,done}));
          const chooseDialog=(title,detail,choices)=>new Promise(done=>ask({title,detail,choices,done}));
          function navigate(id,rid,create=false,importTarget='',templateView=false,nextPreset=null){
            seq.current++;
            if(!rid||current.current?.id!==rid||current.current?.workspaceId!==id){current.current=null;setRoom(null)}
            showRail(false);fail('');notify('');
            focus={workspaceId:id,roomId:rid};if(!central)destinations.set(sessionId,focus);setLocation({...focus,creating:create,importingRoom:importTarget,templating:templateView,preset:nextPreset});
          }
          function publish(r){
            if(!r||r.rev<current.current?.rev)return;
            publishRoom(workspaceId,r.id||roomId,r);
            current.current=r;setRoom(r);
          }
          async function refresh(open){
            const ticket=++loadId.current,start=seq.current;
            try{
              const data=await rpc({action:'list'});if(ticket!==loadId.current)return;
              syncVisibility(data.workspaces.flatMap(w=>w.rooms),data.releasedSessions);publishMenu(data.workspaces);setCatalog(data);
              if(!open||start!==seq.current)return;
              const sessions=ctx.workspaces.list.getSnapshot().items;
              const id=open.workspaceId||sessions.find(x=>x.sessionIds?.includes(open.sessionId))?.workspaceId;
              const w=data.workspaces.find(x=>isRoom(open.sessionId)?x.rooms.some(r=>r.anchorId===open.sessionId):x.id===id||x.sessionIds?.includes(open.sessionId));
              const selected=(open.create||open.importToRoom)?null:w?.rooms.find(r=>r.id===open.roomId||(open.sessionId&&r.anchorId===open.sessionId));
              if(central&&(!w?.enabled||!selected)){fail('群聊未开启或已归档，请从工作区右键管理。');return}
              if((open.dissolve||open.moveTarget)&&w?.enabled&&selected&&current.current?.id===selected.id&&current.current?.workspaceId===w.id){
                if(!central)destinations.set(sessionId,{workspaceId:w.id,roomId:selected.id});
                return;
              }
              setSource(null);navigate(w?.id,w?.enabled?selected?.id:null,Boolean(open.create&&w?.enabled),open.importToRoom||'');
              if(selected)return;
              if(!w&&open.sessionId&&!open.importToRoom)fail('该会话不属于已登记的工作区。请先从 DSH 侧栏选择工作区。');
              if((w||open.importToRoom)&&(open.importBranch||open.importToRoom||open.sessionId)){
                const sid=open.importBranch||open.importToRoom||open.sessionId,sourceGeneration=seq.current;
                const snap=ctx.sessions.list.getSnapshot();
                const titleText=snap.byId[sid]?.title||'';
                const sourceWs=sessions.find(x=>x.sessionIds?.includes(sid));
                const baseSource={workspaceId:w?.id||'',quote:open.quote,importBranch:open.importBranch||open.importToRoom||'',title:titleText,workspaceTitle:sourceWs?.title||''};
                setSource(baseSource);
                await ctx.sessions.refreshProjections(sid);
                const p=ctx.sessions.list.getSnapshot().projectionsBySession[sid]?.values?.modelSelection;
                const value=p?.next||p?.lastUsed;
                if(ticket===loadId.current&&sourceGeneration===seq.current&&value&&data.models.some(x=>keyOf(x)===keyOf(value)))setSource({...baseSource,model:{...value,effort:value.reasoningEffort}});
              }
            }catch(e){if(ticket===loadId.current)warn(e)}
          }
          effect(()=>{const receive=(id,value)=>{if(!central&&id===sessionId)setIntent(value)};links.add(receive);return ()=>{links.delete(receive);seq.current++;loadId.current++}},[]);
          effect(()=>{refresh(intent)},[intent]);
          effect(()=>{
            const onCatalog=data=>{
              if(!data?.workspaces)return;
              setCatalog(old=>old?{...old,workspaces:data.workspaces.map(w=>({...w,sessionIds:old.workspaces.find(x=>x.id===w.id)?.sessionIds}))}:old);
            };
            catalogListeners.add(onCatalog);return ()=>{catalogListeners.delete(onCatalog)};
          },[]);
          effect(()=>{
            if(!roomId)return;
            const sync=data=>{
              const next=data.workspaces?.find(w=>w.enabled&&w.rooms.some(x=>x.id===roomId));
              if(next&&next.id!==workspaceId&&!lock.current)navigate(next.id,roomId);
            };
            catalogListeners.add(sync);return ()=>catalogListeners.delete(sync);
          },[roomId,workspaceId]);
          effect(()=>{if(!roomId||!ws?.enabled)return;
            const generation=seq.current,addr={roomId,workspaceId};let ended=false;
            const pulse=()=>{if(central&&!document.hidden)rpc({...addr,action:'heartbeat'}).catch(e=>{if(!ended)warn(e)})};
            const unsub=subscribeRoom(workspaceId,roomId,{
              locked:()=>lock.current,
              onRoom(next){if(!ended&&generation===seq.current&&next&&next.rev>=(current.current?.rev??-1)){current.current=next;setRoom(next)}},
              onError(e){if(!ended&&generation===seq.current)warn(e)},
            });
            const visible=()=>{if(!document.hidden)pulse()};
            pulse();const heart=setInterval(pulse,5000);document.addEventListener('visibilitychange',visible);
            return ()=>{ended=true;unsub();clearInterval(heart);document.removeEventListener('visibilitychange',visible)};
          },[location,ws?.enabled]);
          async function prepareSessionDeletes(ids,verifyError){
            const groups=[];
            for(let i=0;i<ids.length;i+=200){
              const sessionIds=ids.slice(i,i+200);
              const p=await sessionsApi('delete-preview',{sessionIds});
              if(!p?.previewToken||!Array.isArray(p.subagents)||p.subagentCount!==p.subagents.length)throw Error('DSH 删除预览不完整，请刷新后重试');
              const extra=p.subagents.find(s=>!ids.includes(s.id));
              if(extra)throw Error(`${verifyError}：DSH 额外发现子会话 ${extra.id}（父会话 ${extra.parentSession}），请刷新后重新确认范围`);
              groups.push({sessionIds,previewToken:p.previewToken});
            }
            return groups;
          }
          async function applySessionDisposition(mode,targetIds,groups,deleteError){
            if(mode==='delete'&&groups.length){
              for(const group of groups){
                const result=await sessionsApi('batch',{...group,action:'delete'});
                const bad=result.items?.find(i=>i.status!=='success');
                if(bad||result.items?.length!==group.sessionIds.length)throw Error(bad?.error||deleteError);
              }
            }else if(mode==='show'){
              const byId=ctx.sessions.list.getSnapshot().byId;
              for(const id of targetIds)if(byId[id]?.archived)await ctx.workspaces.unarchiveSession?.(id).catch(()=>{});
            }else if(mode==='archive'){
              for(const id of targetIds)await ctx.workspaces.archiveSession?.(id).catch(()=>{});
            }
          }
          async function act(action,params={},success=''){
            if(lock.current)return;
            const generation=seq.current;
            lock.current=true;setBusy(true);fail('');notify('');
            try{
              const value=await rpc({action,workspaceId,roomId,rev:room?.rev,opId:newKey(),...params});
              if(generation!==seq.current)return;
              if(action==='create'){navigate(workspaceId,value.id);publish(value)}
              else if(action==='enable')navigate(workspaceId,null,params.enabled&&!ws.rooms.length);
              else if(action==='export')notify('已导出至 '+value.path);
              else if(action!=='download')publish(value);
              const after=seq.current;
              if(['enable','create','settings','link'].includes(action))await refresh();
              if(after!==seq.current)return;
              if(action==='selectMemberModel'){
                try{await ctx.sessions.refreshProjections(params.sessionId)}
                catch{if(after===seq.current)notify('模型已切换，原生会话显示待刷新');return value}
              }
              if((action==='create'&&params.members?.some(m=>m.sourceSessionId))||(action==='add'&&params.sourceSessionId)||(action==='recoverMember'&&params.mode==='reset'))await ctx.sessions.refresh();
              if(after!==seq.current)return;
              if(['create','link'].includes(action)&&value.anchorId)await enter(value);
              if(action==='settings'&&params.patch.archived!==undefined){await ctx.sessions.refresh();if(after!==seq.current)return;if(params.patch.archived)navigate(workspaceId)}
              if(value?.linkError)fail('工作区入口：'+value.linkError);
              if(success)notify(success);
              return value;
            }catch(e){if(generation===seq.current)warn(e)}finally{setBusy(false);lock.current=false}
          }
          function describeActiveTopic(r,activeWatches){
            const status=r?.run?.status;
            if(status==='running'){
              const n=r.live?.length||0;
              return n>0?`讨论进行中（${n} 位成员发言中）`:'讨论进行中';
            }
            if(status==='waiting')return activeWatches>0?`后台任务等待唤醒中（${activeWatches} 项监听）`:'等待成员回应中';
            if(status==='paused')return r.run?.reason?`话题已暂停（${r.run.reason}）`:'话题已暂停待处理';
            if(status==='stopping')return '话题正在停止中';
            if(activeWatches>0)return `后台任务监听活跃（${activeWatches} 项）`;
            if(r?.live?.length>0)return `成员发言中（${r.live.length} 位）`;
            return '活动中的话题';
          }
          async function dissolve(rebuild=false){
            rebuild=rebuild===true;
            if(lock.current||!room)return;
            const addr={workspaceId,roomId};
            lock.current=true;setBusy(true);fail('');notify('');
            let started=false;
            try{
              let stopActive=false;
              const actionLabel=rebuild?'重建':'解散';
              const activeWatches=(room.jobWatches||[]).filter(w=>w.status==='active').length;
              const hasTopic=active(room)||(room.live?.length>0)||activeWatches>0;
              const askActiveTopic=async(detailText)=>{
                const pickedAction=await chooseDialog('当前群聊有活动中的话题',detailText,[
                  {
                    value:'stop_and_dissolve',
                    label:`停止当前话题并继续${actionLabel}`,
                    detail:`立即停止群内当前讨论${activeWatches>0?'并取消后台监听':''}，等待发言中断后进入${actionLabel}确认。`,
                    confirmLabel:`停止并继续${actionLabel}`,
                    danger:true,
                  },
                  {
                    value:'stop_only',
                    label:'仅停止当前话题，暂不解散',
                    detail:'先停止当前活跃讨论并保留群聊，方便确认结果后再决定是否解散。',
                    confirmLabel:'仅停止话题',
                  },
                ]);
                if(!pickedAction)return null;
                if(pickedAction==='stop_only'){
                  try{
                    const latest=current.current||room;
                    const stopped=await rpc({...addr,action:'control',command:'stop',rev:latest?.rev,opId:newKey(),...(latest?.run?.id?{runId:latest.run.id}:{}),cancelJobWatches:true});
                    publish(stopped);
                    notify('已停止当前话题，现在可以重新点击解散群聊');
                  }catch(err){
                    if(/没有正在进行的讨论/.test(err?.message||''))notify('当前话题已结束，现在可以解散群聊');
                    else throw err;
                  }
                  return 'stopped';
                }
                return 'proceed';
              };
              if(hasTopic){
                const statusText=describeActiveTopic(room,activeWatches);
                const runningJobs=(room.memberJobs||[]).filter(j=>j.status==='running'||j.status==='stopping').length;
                const jobHint=runningJobs>0?` 当前成员私聊中仍有 ${runningJobs} 个运行中的后台任务，停止群话题会取消自动唤醒监听，下一步可选择保留或删除成员私聊。`:'';
                const decision=await askActiveTopic(`「${room.name}」当前处于「${statusText}」，无法在话题活动期间直接${actionLabel}，请选择处理方式：${jobHint}`);
                if(decision!=='proceed')return;
                stopActive=true;
              }
              let preview;
              try{
                preview=await rpc({...addr,action:'dissolvePreview',...(stopActive?{stopActive:true}:{})});
              }catch(err){
                if(!stopActive&&/活动中的话题|请先结束讨论/.test(err?.message||'')){
                  const decision=await askActiveTopic(`「${room.name}」当前仍有活动中的话题或未结束的讨论，无法直接${actionLabel}，请选择处理方式：`);
                  if(decision!=='proceed')return;
                  preview=await rpc({...addr,action:'dissolvePreview',stopActive:true});
                }else throw err;
              }
              if(preview.room)publish(preview.room);
              const {ids,rev}=preview;
              const anchorId=preview.anchorId||(ANCHOR_PREFIX+room.id);
              const sideIds=new Set(preview.sideIds||[]);
              const memberIds=preview.memberIds||ids.filter(id=>id!==anchorId&&!sideIds.has(id));
              const cleanup=sideIds.size?`群聊入口及其 ${sideIds.size} 个附属会话`:'群聊入口';
              const childHint=preview.memberChildIds?.length?`及其 ${preview.memberChildIds.length} 个子会话`:'';
              const current=room.members.filter(m=>!m.removed);
              let mode='delete';
              if(rebuild){
                const detail=`先为 ${current.map(m=>m.name).join('、')} 创建普通独立会话，保留成员配置和群设置。新会话会列在工作区，不迁移旧聊天。随后`;
                if(!await confirm(`重建「${room.name}」？`,`${detail}删除旧群成员私聊和${cleanup}，共 ${ids.length} 个 DSH 会话（含已移出成员及重置前的历史会话）。无法撤销。不会删除项目文件，公开群记录与群文件保留在加密存储中，不再列出。`))return;
              }else{
                const countHint=memberIds.length>0?`（${memberIds.length} 个私聊${childHint}）`:'（当前暂无已建立私聊）';
                const picked=await chooseDialog(`解散「${room.name}」？`,`以下选项均会永久删除${cleanup}。请选择如何处理成员私聊。公开群记录仍保留在加密存储中，不会删除项目文件或导入分支的原普通对话。`,[
                  {value:'delete',label:`删除群聊并删除成员私聊（共 ${ids.length} 个会话）`,detail:`删除${cleanup}与 ${memberIds.length} 个成员私聊${childHint}，无法撤销。`,confirmLabel:'解散并删除私聊',danger:true},
                  {value:'show',label:`保留成员私聊并显示在工作区${countHint}`,detail:`删除${cleanup}，将成员私聊绑定到当前工作区并解除隐藏。`,confirmLabel:'解散并显示私聊'},
                  {value:'archive',label:`将成员私聊绑定工作区并存档${countHint}`,detail:`删除${cleanup}，将成员私聊归档，可在 DSH 归档列表中找回。`,confirmLabel:'解散并归档私聊'},
                ]);
                if(!picked)return;
                mode=picked;
              }
              const deleteIds=mode==='delete'?ids:ids.filter(id=>id===anchorId||sideIds.has(id));
              const groups=await prepareSessionDeletes(deleteIds,'存在未核实的关联会话，不能安全解散');
              let replacement;
              if(rebuild){
                if((preview.room?.rev??room.rev)!==rev||!current.length)throw Error('旧群已变化或没有有效成员');
                replacement=await rpc({action:'create',workspaceId,name:room.name,members:current,opId:'replacement:'+room.id});
                if(!replacement.anchorId||replacement.id===roomId||replacement.members.length!==current.length||replacement.messages.length)throw Error('新群状态异常，旧群未删除');
                const target={workspaceId,roomId:replacement.id};
                await rpc({...target,action:'settings',patch:room.settings,rev:replacement.rev,opId:'copy:'+room.id});
                for(const m of replacement.members){
                  const {sessionId}=await rpc({...target,action:'privateSession',id:m.id});
                  if(!sessionId.endsWith('-main')||ids.includes(sessionId))throw Error('成员会话验证失败，旧群未删除');
                }
                await ctx.sessions.refresh();
                const list=ctx.sessions.list.getSnapshot().byId;
                if(replacement.members.some(m=>!list[m.sessionId]||list[m.sessionId].origin==='side'))throw Error('新成员尚未同步为普通会话，旧群未删除');
              }
              const start=await rpc({...addr,action:'dissolveStart',confirmed:true,rev,ids:deleteIds,mode});started=true;
              if(start.releasedSessions)syncVisibility([],start.releasedSessions);
              await applySessionDisposition('delete',deleteIds,groups,'部分会话未删除');
              if(mode!=='delete')await applySessionDisposition(mode,memberIds,[],'部分会话处理失败');
              const done=await rpc({...addr,action:'dissolveFinish',rev:start.rev});started=false;
              if(done.releasedSessions)syncVisibility([],done.releasedSessions);
              navigate(workspaceId);await refresh();await ctx.sessions.refresh();
              if(replacement){await enter(replacement);notify('已重建为普通成员会话')}
              else notify(mode==='show'?'群聊已解散，成员私聊已转为普通对话显示在工作区':mode==='archive'?'群聊已解散，成员私聊已绑定工作区并归档隐藏':'群聊已解散并删除成员私聊');
            }catch(e){fail(e.message+(started?'。请从群管理继续解散，已删除的会话不会重建。':''))}
            finally{lock.current=false;setBusy(false)}
          }
          async function disposeMember(m,{isDelete}){
            if(lock.current||!room||!m||(isDelete&&!m.removed))return false;
            const addr={workspaceId,roomId};
            lock.current=true;setBusy(true);fail('');notify('');
            try{
              const {ids=[],busy:memberBusy}=await rpc({...addr,action:'memberSessions',id:m.id});
              let mode=isDelete?'none':'keep';
              if(ids.length>0){
                const picked=await chooseDialog(
                  isDelete?`删除历史成员「${m.name}」？`:`移出成员「${m.name}」？`,
                  isDelete?'该历史成员仍有未处理的私聊会话，请选择处理方式（群聊公屏记录、已分享文件及导入分支的原普通对话均不受影响）：':'请选择如何处理该成员的私聊会话（群内历史发言与已分享文件均保留，导入分支的原普通对话不受影响）：',
                  isDelete?[
                    {value:'delete',label:`删除历史成员并删除私聊会话（${ids.length} 个）`,detail:'从历史成员列表中删除该用户，并删除剩余私聊会话，无法撤销。',confirmLabel:'删除用户并删除私聊',danger:true},
                    {value:'show',label:`删除历史成员，保留私聊并显示在工作区（${ids.length} 个）`,detail:'从历史成员列表中删除该用户，将剩余私聊绑定到当前工作区并作为正常普通对话显示。',confirmLabel:'删除用户并显示私聊'},
                    {value:'archive',label:`删除历史成员，将私聊绑定工作区并存档（${ids.length} 个）`,detail:'从历史成员列表中删除该用户，将剩余私聊绑定到当前工作区并归档隐藏。',confirmLabel:'删除用户并归档私聊'},
                  ]:[
                    {value:'delete',label:`移出并删除成员私聊会话（${ids.length} 个）`,detail:'删除该成员的私聊会话，无法撤销。',confirmLabel:'移出并删除私聊',danger:true},
                    {value:'show',label:`移出，保留私聊并显示在工作区（${ids.length} 个）`,detail:'将该成员私聊绑定到当前工作区并解除隐藏，作为正常普通对话显示。',confirmLabel:'移出并显示私聊'},
                    {value:'archive',label:`移出，将私聊绑定工作区并存档（${ids.length} 个）`,detail:'将该成员私聊绑定到当前工作区并归档不显示，可在 DSH 归档列表中找回。',confirmLabel:'移出并归档私聊'},
                  ]);
                if(!picked)return false;
                mode=picked;
              }else if(!await confirm(
                isDelete?`删除历史成员「${m.name}」？`:`移出 ${m.name}？`,
                isDelete?'将从历史成员列表中永久移除该用户记录并释放其昵称。群公屏中的历史发言、已分享文件，以及已保留在工作区的私聊会话均不受影响。':'保留历史发言和已分享的文件，解除相关等待。'
              ))return false;
              let groups=[];
              if(mode==='delete'&&ids.length){
                if(memberBusy)throw Error('该成员私聊正在运行或排队中，请先停止后再删除其会话');
                groups=await prepareSessionDeletes(ids,'存在未核实的关联会话，未能删除成员私聊');
              }
              const value=isDelete
                ?await rpc({...addr,action:'deleteMember',id:m.id,rev:room.rev,opId:newKey(),sessionAction:mode})
                :await rpc({...addr,action:'member',id:m.id,rev:room.rev,opId:newKey(),patch:{removed:true,...(mode!=='keep'?{sessionAction:mode}:{})}});
              publish(value);
              if(value?.releasedSessions)syncVisibility([],value.releasedSessions);
              await applySessionDisposition(mode,value?.handledSessions||ids,groups,isDelete?'历史成员已删除，但部分私聊会话未能删除':'成员已移出，但部分私聊会话未能删除');
              if(mode!==(isDelete?'none':'keep'))await ctx.sessions.refresh();
              notify(isDelete
                ?(mode==='delete'?`已删除历史成员「${m.name}」并删除剩余私聊`:mode==='show'?`已删除历史成员「${m.name}」，其私聊已显示在工作区`:mode==='archive'?`已删除历史成员「${m.name}」，其私聊已绑定工作区并归档`:`已删除历史成员「${m.name}」`)
                :(mode==='delete'?`已移出「${m.name}」并删除成员私聊会话`:mode==='show'?`已移出「${m.name}」，其私聊已转为普通会话显示在工作区`:mode==='archive'?`已移出「${m.name}」，其私聊已绑定工作区并归档隐藏`:`已移出「${m.name}」`));
              return true;
            }catch(e){warn(e);return false}
            finally{lock.current=false;setBusy(false)}
          }
          const removeMember=m=>disposeMember(m,{isDelete:false});
          const deleteMember=m=>disposeMember(m,{isDelete:true});
          const misplaced=room&&all.find(w=>w.id!==workspaceId&&w.sessionIds?.includes(room.anchorId));
          const repairTarget=room?.workspaceMove?.target||misplaced?.id;
          async function moveGroup(targetWorkspaceId,restore=false){
            if(lock.current||!room)return;
            lock.current=true;setBusy(true);fail('');notify('');
            const addr={workspaceId,roomId,targetWorkspaceId,restore,rev:room.rev};
            try{
              const preview=await rpc({...addr,action:'movePreview'});
              const target=restore?workspaceId:targetWorkspaceId;
              const response=await fetch('session-manager/api/workspaces',{cache:'no-store'});
              const data=await response.json();
              const dest=data.result?.workspaces?.find(w=>w.id===target);
              if(!response.ok||!data.ok||!dest||dest.path!==preview.destination)throw Error('目标工作区目录已变化或会话管理器不可用，请刷新后重试');
              const details=`目标：${dest.title} · ${dest.path}\n共 ${preview.ids.length} 个原生会话，需移动 ${preview.pendingIds.length} 个。`+(restore?'\n恢复到群记录所在工作区。':'\n迁移群记录和加密附件，必要时开启目标工作区群聊。项目文件和消息里的绝对路径不移动。'+(preview.refs.length?`\n以下工作区引用将转为加密副本：\n${preview.refs.join('\n')}`:''));
              if(!await confirm(`${restore?'恢复':'迁移'}「${room.name}」？`,details))return;
              const request={...addr,confirmed:true,ids:preview.ids};
              const plan=await rpc({...request,action:'moveStart'});
              for(const sessionId of plan.pendingIds)await sessionsApi('move',{sessionId,targetWorkspaceId:target,targetRevision:dest.moveRevision});
              await rpc({...request,action:'moveFinish',rev:plan.rev,token:plan.token});
              navigate(target,roomId);await ctx.sessions.refresh();await refreshCatalog(true);await refresh();notify(restore?'群聊已恢复原位':'群聊及关联会话已迁移');
            }catch(e){fail(e.message);await refresh()}finally{lock.current=false;setBusy(false)}
          }
          const consumed=ref(null);
          effect(()=>{
            if(central||(!intent.dissolve&&!intent.moveTarget)||consumed.current===intent||busy||!room||room.anchorId!==intent.sessionId||room.id!==roomId||room.workspaceId!==workspaceId)return;
            consumed.current=intent;
            if(intent.moveTarget){void moveGroup(intent.moveTarget);return}
            void dissolve();
          },[intent,room,busy,central,workspaceId,roomId]);
          const common={busy,act,dissolve,removeMember,deleteMember,confirm,fail,notify,ws,models,presets:catalog?.presets||[],navigate,room:useMemberModels(room),source:source?.workspaceId===workspaceId?source:null,clearSource:()=>setSource(null)};
          const choose=id=>{if(id!==workspaceId)setSource(null);navigate(id)};
          const visibleWs=all.filter(w=>(!ws||ws.id===w.id)&&[w.title,w.path,...w.rooms.map(r=>r.name)].join(' ').toLowerCase().includes(query.toLowerCase()));
          const ordered=w=>w.rooms.filter(r=>!r.archived).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
          const badge=r=>r.archived?'归档':r.id===roomId&&active(room)?'运行':r.id!==roomId&&!r.muted&&seen.has(r.id)&&r.lastSeq>seen.get(r.id)?'未读':r.pinned?'置顶':null;
          const left=rail&&h('aside',{className:'side rail stack',style:{position:'absolute',inset:'0 auto 0 0',zIndex:4}},
            row(icon('group',22),title(label()),grow(),ib('refresh','刷新工作区',()=>{fail('');refresh()}),ib('close','关闭',()=>showRail(false),'bare fold')),
            input(query,setQuery,'查找工作区或群聊',{type:'search'}),
            ...visibleWs.map(w=>h('div',{key:w.id},
              btn([icon('files'),h('span',{className:'grow cut',key:'name'},w.title||w.path),h('small',{key:'flag'},w.error?'异常':w.enabled?String(w.rooms.length):'开启')],()=>choose(w.id),'nav '+(w.id===workspaceId&&!roomId&&!creating?'sel':''),busy,{title:w.path}),
              w.enabled&&ordered(w).map(r=>btn([icon('group'),h('span',{className:'grow cut',key:'room'},r.name),h('small',{key:'state'},badge(r))],()=>{if(w.id!==workspaceId)setSource(null);navigate(w.id,r.id)},'nav '+(r.id===roomId?'sel':''),busy,{key:r.id,title:r.name,style:{paddingLeft:24}})),
              w.enabled&&w.id===workspaceId&&btn('＋ 新建群聊',()=>navigate(w.id,null,true),'nav accent',busy,{style:{paddingLeft:24}}))),
            !visibleWs.length&&sub(query?'没有匹配的工作区':catalog?'请在 DSH 侧栏添加工作区。':'读取中…'));
          const toggleRail=()=>showRail(x=>!x);
          const intro=()=>!catalog?title('正在连接工作区…')
            :importingRoom?h(ImportToRoom,{key:importingRoom,presets:common.presets,workspaces:all,sourceWsId:workspaceId,source,sourceSessionId:importingRoom,fail,notify,navigate,onDone:async(wsId,res)=>{await refresh();navigate(wsId,res?.room?.id);if(res?.room?.anchorId)await enter(res.room).catch(()=>{})}})
            :!ws?stack(title('选择工作区'),sub('从侧栏选择一个已登记的 DSH 工作区。'),...all.map(w=>btn(w.title||w.path,()=>choose(w.id),'nav',false,{key:w.id})))
            :templating&&ws.enabled?h(QuickTemplates,{ws,workspaces:all,models,presets:common.presets,busy,fail,notify,confirm,navigate,onApply:p=>navigate(ws.id,null,true,'',false,p)})
            :creating&&ws.enabled?h(Create,{...common,preset,key:ws.id+':'+(common.source?.importBranch||'')+':'+(preset?.key||'')})
            :roomId&&ws.enabled?stack(title('正在打开群聊…'),btn('返回工作区',()=>choose(workspaceId)))
            :stack(div('big',icon('group',31)),div('tag','RELAY ROOM  /  工作区'),h('h2',null,ws.title),sub(ws.path),
              ws.error?div('danger',ws.error):h(Fragment,null,
                h('p',null,ws.enabled?'选择已有群聊，或创建一组独立会话。':'把不同模型邀请到同一个讨论里。开启后不会自动调用模型，也不会修改项目代码。'),
                div('slab',title('群聊数据'),sub('群记录、图片和明确保存的副本加密保存在工作区 .relay-room/。位置引用跟随原件变化。索引、密钥和原生会话由本机管理。'),sub('请避免将内部资料和聊天记录提交到版本库。')),
                common.source&&div('hint',common.source.quote?'已选中文本，进入群聊后可插入公开草稿。':common.source.model?'新建群聊时使用所选会话的模型，不复制其历史。':'该会话未提供可用的模型配置，请手动选择模型。'),
                ws.enabled?stack(row(btn('＋ 新建群聊',()=>navigate(ws.id,null,true),'solid',busy),btn('从模板 / 已有群建群',()=>navigate(ws.id,null,false,'',true),'soft',busy)),
                  ...ordered(ws).map(r=>row(btn(r.name,()=>enter(r,source?.quote?{quote:source.quote}:null).catch(warn),'nav grow',busy,{key:r.id}),btn('管理',()=>navigate(ws.id,r.id),'bare',busy))),
                  ws.rooms.some(r=>r.archived)&&h('details',null,h('summary',null,'已归档'),...ws.rooms.filter(r=>r.archived).map(r=>btn(r.name,()=>navigate(ws.id,r.id),'nav',busy,{key:r.id}))))
                  :btn('开启工作区群聊',()=>act('enable',{enabled:true}),'solid',busy)));
          return h('section',{className:'rr7'+(central?' rrCentral':''),'aria-label':central?'工作区群聊':'群聊管理',onKeyDown:e=>{if(e.key==='Escape')showRail(false)}},h('style',null,css),!central&&left,
            div('column',(error||note)&&h('div',{className:'note line '+(error?'danger':'accent'),role:error?'alert':'status'},div('grow',error||note),ib('close','关闭提示',()=>{fail('');notify('')})),
              repairTarget&&div('hint',sub(`群聊迁移未完成：${ws?.title} → ${all.find(w=>w.id===repairTarget)?.title||repairTarget}`),row(btn('继续迁移',()=>moveGroup(repairTarget),'accent',busy),btn('恢复原工作区',()=>moveGroup(repairTarget,true),'bare',busy))),
              room&&ws?.enabled&&!room.anchorId&&btn('在工作区显示此群聊',()=>act('link'),'bare accent',busy),
              central?(room&&ws?.enabled?h(Chat,{...common,seat,key:workspaceId+':'+roomId,toggleRail:()=>go({workspaceId,sessionId})}):sub(error?'':'正在打开群聊…')):
              room&&ws?.enabled?h(Manage,{...common,key:roomId}):h(Fragment,null,div('bar',ib('menu','群聊列表',toggleRail,'bare fold'),title('群聊管理'),grow(),ib('refresh','重新加载',()=>{fail('');refresh(focus)})),div('scroll',div('center',intro())))),
            question&&h(Dialog,{question,finish:value=>{ask(null);question.done(value)}}));
        }
        // --- client/views-setup.js ---
        function ImportToRoom({workspaces,sourceWsId,source,sourceSessionId,fail,notify,navigate,onDone,presets=[]}){
          const [agentPreset,setPreset]=state('');
          const [query,setQuery]=state(''),[picked,setPicked]=state(null),[nick,setNick]=state(()=>cleanNick([],source?.title||source?.model?.model||'')),[submitting,setSubmitting]=state(false);
          const edited=ref(false);
          effect(()=>{
            if(edited.current||!source)return;
            const suggested=cleanNick([],source.title||source.model?.model||'');
            if(suggested)setNick(suggested);
          },[source?.title,source?.model?.model]);
          const rows=[];
          for(const w of workspaces||[]){
            if(!w.enabled)continue;
            for(const r of w.rooms||[]){
              if(r.archived)continue;
              rows.push({ws:w,room:r,crossWorkspace:Boolean(sourceWsId&&w.id!==sourceWsId)});
            }
          }
          rows.sort((a,b)=>Number(a.crossWorkspace)-Number(b.crossWorkspace)||Number(!!b.room.pinned)-Number(!!a.room.pinned));
          const q=query.trim().toLowerCase();
          const shown=rows.filter(item=>!q||[item.room.name,item.ws.title,item.ws.path].join(' ').toLowerCase().includes(q));
          async function submit(){
            if(!picked||submitting)return;
            setSubmitting(true);fail('');notify('');
            try{
              const res=await quickImportBranch(picked.ws.id,picked.room,sourceSessionId,nick,agentPreset);
              await onDone(picked.ws.id,res);
            }catch(e){fail(e?.message||'导入分支失败')}
            finally{setSubmitting(false)}
          }
          return stack(
            row(ib('back','返回',()=>navigate(sourceWsId)),h('h2',null,'导入分支到已有群聊')),
            div('slab',
              title('来源普通对话'),
              h('strong',{className:'cut',style:{display:'block'}},source?.title||sourceSessionId),
              sub([source?.workspaceTitle,source?.model?.model].filter(Boolean).join(' · ')||'当前会话分支'),
              sub('使用 DSH 原生分支复制截至最近已完成轮次的上下文，原对话不受影响，也不会自动公开给其他群成员。')),
            field('导入后的成员昵称（可改）',input(nick,v=>{edited.current=true;setNick(v)},'留空则自动生成',{maxLength:32})),
            presetField(presets,agentPreset,setPreset,true),
            div('slab',
              row(title(`选择目标群聊 · 共 ${rows.length} 个`),grow()),
              input(query,setQuery,'搜索群聊名称或工作区',{type:'search',className:'memberSearch'}),
              !rows.length&&stack(sub('当前没有可导入的已有群聊。'),btn('改为新建群聊并导入此分支',()=>openCreateFromBranch(sourceSessionId).catch(e=>fail(e.message)),'solid',submitting)),
              rows.length>0&&!shown.length&&sub('没有匹配的群聊'),
              rows.length>0&&shown.length>0&&h('div',{className:'stack',style:{maxHeight:280,overflow:'auto'}},
                ...shown.map(item=>{
                  const active=picked?.room.id===item.room.id&&picked?.ws.id===item.ws.id;
                  return row(
                    div('grow',
                      h('strong',{className:'cut',style:{display:'block'}},item.room.name),
                      sub([item.crossWorkspace?'跨工作区 · '+(item.ws.title||item.ws.path):'当前工作区',item.room.memberCount!=null?`${item.room.memberCount} 位成员`:''].filter(Boolean).join(' · '))),
                    btn(active?'✓ 已选':'选择',()=>setPicked(item),active?'sel':'bare accent',submitting,{key:item.ws.id+':'+item.room.id}));
                }))),
            row(grow(),btn('取消',()=>navigate(sourceWsId),'bare',submitting),btn(submitting?'导入中…':picked?`导入到「${picked.room.name}」`:'请先选择目标群聊',submit,'solid',submitting||!picked)));
        }
        function BranchPicker({workspaceId,models,onPick,onCancel,selectedId=''}){
          const [rows,setRows]=state(null),[error,setError]=state(''),[query,setQuery]=state(''),[loading,setLoading]=state('');
          effect(()=>{
            let closed=false;setError('');setRows(null);
            rpc({action:'importCandidates',workspaceId}).then(list=>{
              if(closed)return;
              const snap=ctx.sessions.list.getSnapshot();
              const enriched=(list||[]).map(item=>{
                const meta=snap.byId[item.id];
                const sel=snap.projectionsBySession[item.id]?.values?.modelSelection;
                const modelVal=sel?.next||sel?.lastUsed;
                return {
                  ...item,
                  title:meta?.title||item.id.slice(0,16),
                  blank:Boolean(meta?.blank),
                  updatedAt:meta?.updatedAt||item.createdAt||0,
                  model:modelVal&&models.some(x=>keyOf(x)===keyOf(modelVal))?{...modelVal,effort:modelVal.reasoningEffort||''}:null,
                };
              }).filter(x=>!x.blank).sort((a,b)=>Number(!!b.sameWorkspace)-Number(!!a.sameWorkspace)||b.updatedAt-a.updatedAt);
              setRows(enriched);
            },e=>{if(!closed)setError(e.message)});
            return ()=>{closed=true};
          },[workspaceId]);
          const q=query.trim().toLowerCase();
          const shown=(rows||[]).filter(x=>!q||[x.title,x.workspaceTitle,x.id,x.model?.model].join(' ').toLowerCase().includes(q));
          async function pick(item){
            setLoading(item.id);
            try{
              let model=item.model;
              if(!model){
                await ctx.sessions.refreshProjections(item.id).catch(()=>{});
                const sel=ctx.sessions.list.getSnapshot().projectionsBySession[item.id]?.values?.modelSelection;
                const val=sel?.next||sel?.lastUsed;
                if(val&&models.some(x=>keyOf(x)===keyOf(val)))model={...val,effort:val.reasoningEffort||''};
              }
              onPick({sessionId:item.id,title:item.title,workspaceId:item.workspaceId,workspaceTitle:item.workspaceTitle,sameWorkspace:item.sameWorkspace,model});
            }finally{setLoading('')}
          }
          return div('slab',
            row(title('选择要导入分支的普通对话'),grow(),onCancel&&btn('收起',onCancel,'bare')),
            input(query,setQuery,'搜索对话标题、工作区或模型',{type:'search',className:'memberSearch'}),
            error&&h('small',{role:'alert',className:'danger'},error),
            !rows&&!error&&sub('正在读取可导入的普通对话…'),
            rows&&!shown.length&&sub(q?'没有匹配的普通对话':'暂无可导入分支的已完成普通对话'),
            rows&&shown.length>0&&h('div',{className:'stack',style:{maxHeight:240,overflow:'auto'}},
              ...shown.slice(0,40).map(item=>row(
                div('grow',
                  h('strong',{className:'cut',style:{display:'block'}},item.title),
                  sub([item.sameWorkspace?'当前工作区':(item.workspaceTitle?'跨工作区 · '+item.workspaceTitle:'未绑定工作区'),item.model?.model].filter(Boolean).join(' · '))
                ),
                btn(selectedId===item.id?'已选':loading===item.id?'读取中…':'选择',()=>pick(item),selectedId===item.id?'sel':'bare accent',Boolean(loading),{key:item.id})
              ))
            ),
            sub('将使用 DSH 原生分支（fork）复制最近已完成的对话上下文，原对话不受影响。'));
        }
        function pickDiverseModels(models,count){
          if(!models.length)return Array.from({length:count},()=>null);
          const picked=[],usedKeys=new Set(),usedProviders=new Set();
          const add=m=>{if(!m||picked.length>=count)return;picked.push(m);usedKeys.add(keyOf(m));usedProviders.add(m.provider)};
          add(models.find(m=>m.default)||models[0]);
          for(const m of models)if(!usedProviders.has(m.provider))add(m);
          for(const m of models)if(!usedKeys.has(keyOf(m)))add(m);
          const distinct=picked.length;
          while(picked.length<count)picked.push(picked[picked.length%distinct]);
          return picked;
        }
        function templateMember(m,route){
          return {...pickMember(m),provider:route?.provider||'',model:route?.model||'',effort:route?.efforts?.includes(m.effort)?m.effort:''};
        }
        function QuickTemplates({ws,workspaces,models,presets=[],busy,fail,notify,confirm,navigate,onApply}){
          const unavailable=m=>m.agentPreset&&!presets.some(p=>p.id===m.agentPreset);
          const modeLabel=m=>!m.agentPreset?'跟随默认':unavailable(m)?`${m.agentPreset}（不可用）`:presetText(presets.find(p=>p.id===m.agentPreset)).name;
          const [query,setQuery]=state(''),[loading,setLoading]=state('');
          const [templates,setTemplates]=state(null),[saving,setSaving]=state(false),[draft,setDraft]=state(null),[reloadTpl,refreshTpl]=state(0);
          effect(()=>{
            let closed=false;
            rpc({action:'templates'}).then(list=>{if(!closed)setTemplates(list||[])},e=>{if(!closed){setTemplates([]);fail(e?.message||'读取模板失败')}});
            return ()=>{closed=true};
          },[reloadTpl]);
          const resolveTemplateMembers=tpl=>{
            const autoCount=tpl.members.filter(m=>!m.model).length;
            const autoModels=pickDiverseModels(models,Math.max(1,autoCount));
            let autoIdx=0,fallbackCount=0;
            const members=tpl.members.map(m=>{
              if(m.provider&&m.model){
                const valid=models.find(x=>keyOf(x)===keyOf(m));
                if(valid)return templateMember(m,valid);
                fallbackCount++;
              }
              const picked=autoModels[autoIdx++]||models.find(x=>x.default)||models[0];
              return templateMember(m,picked);
            });
            return {members,fallbackCount};
          };
          const applyTemplate=tpl=>{
            const {members,fallbackCount}=resolveTemplateMembers(tpl);
            const note=`已载入「${tpl.name}」模板（${members.length} 位成员）${fallbackCount?`，其中 ${fallbackCount} 个指定模型当前不可用已自动替换为可用模型`:''}，可自由修改后创建。`;
            onApply({key:`tpl:${tpl.id}:${Date.now()}`,name:tpl.name,members,note});
          };
          const openNewTemplate=()=>setDraft({id:'',name:'',desc:'',members:[{name:'A',provider:'',model:'',effort:'',hint:''},{name:'B',provider:'',model:'',effort:'',hint:''}]});
          const openEditTemplate=(tpl,copy=false)=>setDraft({id:copy?'':tpl.id,name:copy?`${tpl.name} · 副本`.slice(0,80):tpl.name,desc:tpl.desc||'',members:tpl.members.map(pickMember)});
          async function saveDraft(){
            if(!draft||saving)return;
            setSaving(true);fail('');notify('');
            try{
              const next=await rpc({action:'saveTemplate',template:draft});
              setTemplates(next);setDraft(null);
              notify(draft.members.some(unavailable)?'已保留不可用模式，使用前请启用预设或重新选择。':draft.id?'已保存模板修改':'已添加新模板');
            }catch(e){fail(e?.message||'保存模板失败')}
            finally{setSaving(false)}
          }
          async function removeTemplate(tpl){
            if(saving||!await confirm(`删除模板「${tpl.name}」？`,'仅删除该群聊模板，不会影响已创建的群聊。'))return;
            setSaving(true);fail('');notify('');
            try{
              const next=await rpc({action:'deleteTemplate',id:tpl.id});
              setTemplates(next);
              notify(`已删除模板「${tpl.name}」`);
            }catch(e){fail(e?.message||'删除模板失败')}
            finally{setSaving(false)}
          }
          async function resetDefaults(){
            if(saving||!await confirm('恢复默认模板？','将重置为内置的 4 个默认模板，你自定义的模板修改将会被清除。'))return;
            setSaving(true);fail('');notify('');
            try{
              const next=await rpc({action:'resetTemplates'});
              setTemplates(next);setDraft(null);
              notify('已恢复默认模板');
            }catch(e){fail(e?.message||'恢复默认模板失败')}
            finally{setSaving(false)}
          }
          const rooms=[];
          for(const w of workspaces||[]){
            if(!w.enabled)continue;
            for(const r of w.rooms||[]){
              rooms.push({ws:w,room:r,crossWorkspace:w.id!==ws.id});
            }
          }
          rooms.sort((a,b)=>Number(a.crossWorkspace)-Number(b.crossWorkspace)||Number(!!a.room.archived)-Number(!!b.room.archived)||Number(!!b.room.pinned)-Number(!!a.room.pinned));
          const q=query.trim().toLowerCase();
          const shown=rooms.filter(item=>!q||[item.room.name,item.ws.title,item.ws.path].join(' ').toLowerCase().includes(q));
          async function cloneRoom(item,asTemplate=false){
            if(loading)return;
            const key=item.ws.id+':'+item.room.id+(asTemplate?':tpl':'');
            setLoading(key);fail('');
            try{
              const detail=await rpc({action:'get',workspaceId:item.ws.id,roomId:item.room.id});
              const activeMembers=(detail?.members||[]).filter(m=>!m.removed);
              await Promise.allSettled(activeMembers.filter(m=>!m.fresh&&m.sessionId).map(m=>ctx.sessions.refreshProjections(m.sessionId)));
              const projections=ctx.sessions.list.getSnapshot().projectionsBySession;
              for(const m of activeMembers){
                const values=!m.fresh&&projections[m.sessionId]?.values;
                const current=values?.agentPreset,route=values?.modelSelection?.next;
                if(route?.provider&&route.model)Object.assign(m,{provider:route.provider,model:route.model,effort:route.reasoningEffort||''});
                if(typeof current==='string'&&current)m.agentPreset=current;
              }
              if(!activeMembers.length)throw Error('该群当前没有可复用的有效成员');
              if(asTemplate){
                const members=activeMembers.map(m=>{
                  const valid=models.find(x=>keyOf(x)===keyOf(m));
                  return templateMember(m,valid);
                });
                setDraft({id:'',name:`${item.room.name}模板`.slice(0,80),desc:`复用自「${item.room.name}」的成员配置`,members});
                return;
              }
              let fallbackCount=0;
              const members=activeMembers.map(m=>{
                const valid=models.find(x=>keyOf(x)===keyOf(m));
                if(valid)return templateMember(m,valid);
                fallbackCount++;
                return templateMember(m,models.find(x=>x.default)||models[0]);
              });
              const note=`已复用「${item.room.name}」的 ${members.length} 位成员配置（不复制历史记录）${fallbackCount?`，其中 ${fallbackCount} 个原模型当前不可用已自动替换为默认模型`:''}。`;
              onApply({key:`clone:${item.room.id}:${Date.now()}`,name:`${item.room.name} · 副本`.slice(0,80),members,note});
            }catch(e){fail(e?.message||'读取群配置失败')}
            finally{setLoading('')}
          }
          if(draft){
            const setMember=(i,patch)=>setDraft(d=>({...d,members:d.members.map((x,j)=>j===i?{...x,...patch}:x)}));
            const addDraftMember=()=>setDraft(d=>({...d,members:[...d.members,{name:memberName(d.members),provider:'',model:'',effort:'',hint:''}]}));
            const delDraftMember=i=>setDraft(d=>({...d,members:d.members.filter((_,j)=>j!==i)}));
            return stack(
              row(ib('back','返回模板列表',()=>setDraft(null)),h('h2',null,draft.id?'编辑群聊模板':'新建群聊模板')),
              field('模板名称',input(draft.name,name=>setDraft(d=>({...d,name})),'例如：我的多模型开发组',{maxLength:80})),
              field('模板说明（可选）',input(draft.desc,desc=>setDraft(d=>({...d,desc})),'简述适用场景或协作方式',{maxLength:300})),
              ...draft.members.map((m,i)=>{
                const selected=m.model?models.find(x=>keyOf(x)===keyOf(m)):null;
                const modelVal=m.model?keyOf(m):'';
                const modelChoices=[['','自动搭配可用模型'],...(m.model&&!selected?[[modelVal,`${m.model}（当前不可用）`]]:[]),...models.map(x=>[keyOf(x),`${x.model} · ${x.provider}`])];
                return h('div',{key:i,className:'slab'},
                  row(avatar(m.name),title(`成员 ${i+1}`),grow(),draft.members.length>1&&ib('close','删除此成员',()=>delDraftMember(i))),
                  field('成员名',input(m.name,name=>setMember(i,{name}),'例如 主审',{maxLength:32})),
                  presetField(presets,m.agentPreset,agentPreset=>setMember(i,{agentPreset}),false),
                  field('初始模型',select(modelVal,modelChoices,val=>{
                    if(!val)return setMember(i,{provider:'',model:'',effort:''});
                    const found=models.find(x=>keyOf(x)===val);
                    if(found)setMember(i,{provider:found.provider,model:found.model,effort:''});
                  },'初始模型')),
                  selected?.efforts?.length>0&&field('推理强度',select(m.effort,[['','自动'],...selected.efforts.map(x=>[x,x])],effort=>setMember(i,{effort}),'推理强度')),
                  field('补充提示（可选）',area(m.hint,hint=>setMember(i,{hint}),'例如：重点检查边界条件与回归风险',{maxLength:3000})));
              }),
              row(btn('＋ 添加成员',addDraftMember,'',saving||draft.members.length>=20)),
              sub('模型选「自动搭配可用模型」时，使用模板会自动优先挑选不同提供方的可用模型。'),
              row(grow(),btn('取消',()=>setDraft(null),'bare',saving),btn(saving?'保存中…':'保存模板',saveDraft,'solid',saving||!draft.name.trim()||!draft.members.length||draft.members.some(m=>!m.name.trim()))));
          }
          return stack(
            row(ib('back','返回',()=>navigate(ws.id)),h('h2',null,'从模板 / 已有群建群')),
            sub(ws.title+' · '+ws.path),
            !models.length&&div('hint','没有可用的模型，请在 DSH 设置中选择模型并刷新。'),
            div('slab',
              row(title('群聊模板'+(templates?` · ${templates.length}`:'')),grow(),
                btn('刷新',()=>refreshTpl(n=>n+1),'bare',busy||saving),
                btn('＋ 新建模板',openNewTemplate,'soft',busy||saving),
                btn('恢复默认',resetDefaults,'bare',busy||saving)),
              sub('可自定义增删改模板；成员既可指定具体模型，也可设为自动搭配可用模型。'),
              !templates&&sub('正在读取模板…'),
              templates&&!templates.length&&sub('当前没有已保存的模板，可点右上角「＋ 新建模板」或「恢复默认」。'),
              ...(templates||[]).map(tpl=>{
                const {members:resolved}=resolveTemplateMembers(tpl);
                const modelSummary=tpl.members.map((m,i)=>m.model?m.model:`自动(${resolved[i]?.model||'默认'})`);
                return h('div',{key:tpl.id,className:'slab'},
                  row(h('strong',{className:'grow'},tpl.name),h('span',{className:'badge'},`${tpl.members.length} 位成员`),
                    btn('编辑',()=>openEditTemplate(tpl),'bare',busy||saving),
                    btn('复制',()=>openEditTemplate(tpl,true),'bare',busy||saving),
                    btn('删除',()=>removeTemplate(tpl),'bare danger',busy||saving)),
                  tpl.desc&&sub(tpl.desc),
                  sub(`成员：${tpl.members.map(m=>`${m.name}（${modeLabel(m)}）`).join('、')} · 模型：${modelSummary.join(' / ')}`),
                  row(grow(),btn('使用此模板',()=>applyTemplate(tpl),'soft',busy||saving||!models.length)));
              })),
            div('slab',
              row(title(`复用已有群配置 · ${rooms.length}`),grow()),
              sub('仅复制群成员昵称、模型、推理强度与补充提示，不复制聊天记录和原私聊。'),
              rooms.length>3&&input(query,setQuery,'搜索群名称或工作区',{type:'search',className:'memberSearch'}),
              !rooms.length&&sub('暂无可复用的已有群聊。'),
              rooms.length>0&&!shown.length&&sub('没有匹配的群聊'),
              shown.length>0&&h('div',{className:'stack',style:{maxHeight:260,overflow:'auto'}},
                ...shown.map(item=>{
                  const k=item.ws.id+':'+item.room.id;
                  return h('div',{key:k,className:'row'},
                    div('grow',
                      h('strong',{className:'cut',style:{display:'block'}},item.room.name),
                      sub([item.crossWorkspace?'跨工作区 · '+(item.ws.title||item.ws.path):'当前工作区',item.room.archived?'已归档':''].filter(Boolean).join(' · '))),
                    btn(loading===k?'读取中…':'复用建群',()=>cloneRoom(item,false),'soft',busy||Boolean(loading)),
                    btn(loading===k+':tpl'?'读取中…':'存为模板',()=>cloneRoom(item,true),'bare',busy||Boolean(loading)));
                }))));
        }
        function Create({ws,source,models,busy,act,navigate,preset,fail,notify,presets}){
          const branchId=source?.importBranch||'';
          const [name,setName]=state(()=>preset?.name||(branchId&&source?.title?`${source.title.slice(0,24)} · 讨论`:''));
          const [members,set]=state(()=>preset?.members?.length?preset.members:branchId?[{...makeMember(models,cleanNick([],source?.title||source?.model?.model),source?.model),sourceSessionId:branchId,sourceTitle:source?.title||'',sourceWorkspaceTitle:source?.workspaceTitle||''}]:[makeMember(models,'A',source?.model)]);
          const [picking,setPicking]=state(false),[savingTpl,setSavingTpl]=state(false),synced=ref(false);
          effect(()=>{
            if(!branchId||preset||synced.current||!source?.model)return;
            synced.current=true;
            set(list=>list.map((x,i)=>i===0&&x.sourceSessionId===branchId?{...x,provider:source.model.provider,model:source.model.model,effort:source.model.effort||''}:x));
          },[branchId,preset,source?.model]);
          function addBranch(item){
            set(list=>[...list,{...makeMember(models,cleanNick(list,item.title||item.model?.model),item.model),sourceSessionId:item.sessionId,sourceTitle:item.title,sourceWorkspaceTitle:item.workspaceTitle}]);
            setPicking(false);
          }
          async function saveAsTemplate(){
            if(savingTpl)return;
            setSavingTpl(true);fail('');notify('');
            try{
              const tplName=(name.trim()||`${members.map(m=>m.name.trim()).filter(Boolean).slice(0,3).join('+')||'自定义'}模板`).slice(0,80);
              await rpc({action:'saveTemplate',template:{name:tplName,desc:'',members:members.map(m=>pickMember(m))}});
              notify(`已保存模板「${tplName}」，可在「从模板 / 已有群建群」中随时使用或编辑`);
            }catch(e){fail(e?.message||'保存模板失败')}
            finally{setSavingTpl(false)}
          }
          return stack(row(ib('back','返回',()=>navigate(ws.id)),h('h2',null,'新建群聊')),sub(ws.title+' · '+ws.path),
            preset?.note&&div('hint',preset.note),
            field('群名称',input(name,setName,'例如：方案讨论',{maxLength:80})),
            !models.length&&div('hint','没有可用的模型，请在 DSH 设置中选择模型并刷新。'),
            members.map((m,i)=>h('div',{key:i,className:'slab'},
              row(avatar(m.name),title(`成员 ${i+1}`),m.sourceSessionId&&sub('导入分支'),grow(),members.length>1&&ib('close','删除此成员',()=>set(members.filter((_,j)=>i!==j)))),
              m.sourceSessionId&&div('hint',`分支来源：${m.sourceTitle||m.sourceSessionId}${m.sourceWorkspaceTitle?' · '+m.sourceWorkspaceTitle:''}（不修改原对话，仅作该成员私聊记忆）`),
              editor(models,m,v=>set(members.map((x,j)=>i===j?{...x,...v}:x)),false,presets,!!m.sourceSessionId))),
            row(btn('＋ 添加成员',()=>set([...members,makeMember(models,memberName(members))])),
              btn(picking?'收起对话列表':'＋ 导入对话分支',()=>setPicking(x=>!x),'soft')),
            picking&&h(BranchPicker,{workspaceId:ws.id,models,onPick:addBranch,onCancel:()=>setPicking(false)}),
            sub('每位成员使用独立 DSH 会话。默认可访问项目文件，项目外沿用各成员独立会话的文件权限。'),
            row(btn(savingTpl?'保存中…':'存为模板',saveAsTemplate,'bare',busy||savingTpl||members.some(m=>!m.name.trim())),grow(),btn('取消',()=>navigate(ws.id),'bare',busy),btn(busy?'创建中…':'创建群聊',()=>act('create',{name,members:members.map(m=>({...pickMember(m),...(m.sourceSessionId?{sourceSessionId:m.sourceSessionId}:{})}))}),'solid',busy||!name.trim()||members.some(m=>!m.model||!m.name.trim()))));
        }
        // --- client/views-chat.js ---
        const channels={public:'群内公开',direct:'成员单聊',private:'独立私聊',temp:'临时私聊'};
        const levels={chat:'仅聊天',inspect:'只读检查',project:'允许执行'};
        const policyTips={chat:'只使用群聊资料，不调用项目工具。',inspect:'可列出和读取项目文件，不开放写入或终端。',project:'可使用成员已有的原生工具，仍受宿主权限与审批限制。'};
        const watchKinds={discussion:'群内发言',member:'指定成员',reply:'回复自己',batch:'独立作答结束',revision:'候选方案',file:'文件共享',outcome:'成果提交',review:'复查结论',user:'人类新消息'};
        const choices=(labels,value,set)=>row(...Object.entries(labels).map(([k,v])=>btn(v,()=>set(k),value===k?'sel':'bare',false,{key:k,'aria-pressed':value===k})));
        const workLabels={assigned:'待提交',submitted:'已提交 · 待复查',unconfirmed:'运行结束 · 未确认完成',pass:'成员认可',rework:'要求返工',blocked:'等待人类决定',cancelled:'已取消'};
        const describe=q=>q.isolated?'独立作答':q.goalRun?'目标推进':'自主协作';
        const states={running:'进行中',paused:'已暂停',stopping:'正在停止',stopped:'已停止',done:'已结束',failed:'出现异常',waiting:'等待中',cancelled:'已取消',triggered:'已触发'};
        const tabs={memory:'群记忆',goal:'群聊目标',members:'群聊信息',member:'成员详情',add:'添加成员',settings:'群设置',files:'群文件',search:'查找聊天记录',run:'协作详情',versions:'方案记录',tasks:'任务与成果'};
        const goalStates={active:'共享中',paused:'已暂停',ready:'待确认完成',blocked:'等待决定',completed:'已完成',ended:'已结束'};
        const strategies=[['context','仅作长期共享背景'],['discussion','随讨论推进'],['auto','有界自动推进']];
        const goalLabel=r=>r.goal?.status==='active'&&r.run?.goalRun&&active(r)?(r.run.status==='paused'?'已暂停':'推进中'):goalStates[r.goal?.status];
        const timeFmt=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
        const time=at=>timeFmt.format(new Date(at));
        const CopyAction=memo(function CopyAction({text,fail}){
          const [copied,setCopied]=state(false),attempt=ref(0),timer=ref(null);
          effect(()=>()=>{attempt.current++;clearTimeout(timer.current)},[]);
          async function copy(){
            const id=++attempt.current;
            clearTimeout(timer.current);setCopied(false);
            try{await navigator.clipboard.writeText(text)}catch{
              if(id===attempt.current)fail('未能复制，请选中文本后手动复制。');return;
            }
            if(id!==attempt.current)return;
            setCopied(true);timer.current=setTimeout(()=>setCopied(false),1800);
          }
          return h('span',{className:'rrCopy'},btn('复制',copy,'bare'),copied&&h('span',{role:'status'},'已成功复制'));
        });
        function Manage(props){
          const {room:r,ws,fail,navigate}=props,[tab,open]=state('members'),[who,choose]=state('');
          const by=id=>r.members.find(m=>m.id===id),members=r.members.filter(m=>!m.removed);
          const jump=action=>enter(r,action).catch(fail);
          const side={...props,tab,open,view:(t,m)=>{choose(m?.id);open(t)},person:by(who),members,by,name:id=>by(id)?.name||'已退出',live:active(r),
            talk:(channel,id)=>jump({channel,id}),find:seq=>jump({seq}),pub:true,list:r.messages.filter(x=>x.channel==='public'),files:[],attach:ids=>jump({files:ids}),
            pending:(r.invites||[]).filter(i=>i.status==='pending'),ctl:(command,data)=>props.act('control',{command,runId:r.run?.id,controlEpoch:r.run?.controlEpoch||0,...data})};
          return h(Fragment,null,div('bar',ib('back','返回',()=>tab==='members'?navigate(ws.id):open('members')),title(tab==='members'?`${r.name} (${members.length})`:tabs[tab]),grow(),!r.archived&&mount.getSnapshot()!==r.anchorId&&btn('打开群聊',()=>jump(),'solid')),
            div('scroll',h(Side,{key:tab+who,...side})));
        }
        function FailureCard({message:m,room:r,who,models=[],run,act,busy,confirm,fail}){
          const f=m.failure;
          const [panel,setPanel]=state('');
          const currentKey=f.provider&&f.model?`${f.provider}/${f.model}`:(who?.provider&&who?.model?`${who.provider}/${who.model}`:'');
          const defaultPick=()=>{
            if(['quota','auth','rate_limit'].includes(f.kind)){
              const alt=models.find(x=>keyOf(x)!==currentKey);
              if(alt)return alt;
            }
            return models.find(x=>keyOf(x)===currentKey)||models.find(x=>x.default)||models[0]||null;
          };
          const [picked,setPicked]=state(()=>defaultPick());
          const [effort,setEffort]=state(()=>defaultPick()?.effort||'');
          const activeFailure=Boolean(run&&run.id===m.runId&&run.status==='paused'&&!r.archived&&who&&!who.removed&&run.failures?.some(x=>x.memberId===f.memberId&&x.seq===m.seq));
          const pendingInbox=Object.entries(r.inboxes||{}).some(([id,list])=>id!==f.memberId&&list?.length>0);
          const hasOthers=Boolean(run&&(pendingInbox||(r.live||[]).some(x=>x.id!==f.memberId)||run.failures?.some(x=>x.memberId!==f.memberId)||(r.waits||[]).some(w=>w.status==='waiting'&&w.memberId!==f.memberId)));
          const modelText=[f.model||who?.model,f.provider||who?.provider,f.effort||who?.effort].filter(Boolean).join(' · ');
          const progressParts=[];
          if(f.steps>0)progressParts.push(`停止前已执行 ${f.steps} 步`);
          if(f.lastActivity)progressParts.push(`最后操作：${f.lastActivity}`);
          if(f.retryInfo)progressParts.push(f.retryInfo);
          const preferSwitch=['quota','rate_limit','auth','context'].includes(f.kind);
          const preferReset=f.kind==='corrupt';
          const openPanel=next=>{
            if(panel===next){setPanel('');return}
            const p=defaultPick();
            setPicked(p);setEffort(p?.effort||'');setPanel(next);
          };
          const selected=models.find(x=>picked&&keyOf(x)===keyOf(picked))||defaultPick();
          const runRecover=async(mode,extra={})=>{
            const ok=await act('recoverMember',{runId:run.id,memberId:who.id,mode,...extra});
            if(ok)setPanel('');
          };
          const handleReset=async()=>{
            if(!await confirm(`重置 ${who.name} 的会话并继续讨论？`,'仅重置该成员的底层原生会话，群聊记录、其他成员与已交付文件完全不受影响，旧会话保留在历史会话中。'))return;
            await runRecover('reset',selected&&panel==='reset'?{provider:selected.provider,model:selected.model,effort:effort||''}:{});
          };
          return div('rrFailureCard'+(activeFailure?' active':''),
            row(h('span',{className:'badge rrFailureBadge'},f.title||'成员发言异常'),
              modelText&&sub(modelText),
              f.resolved&&h('span',{className:'badge rrFailureResolved'},f.resolved.label)),
            h('div',{className:'rrFailureSummary'},f.summary||m.text),
            progressParts.length>0&&div('rrFailureMeta',progressParts.join(' · ')),
            f.partial&&div('rrFailureQuote',sub('停止前已输出片段：'),h('div',null,f.partial)),
            f.raw&&h('details',{className:'rrFailureRaw'},h('summary',null,'查看技术报错详情'+(f.code?`（${f.code}）`:'')),h('pre',null,f.raw)),
            activeFailure&&div('stack',
              div('row rrFailureActions',
                preferReset&&btn('重置会话并重试',()=>openPanel('reset'),'solid',busy),
                !preferReset&&models.length>0&&btn('切换模型并重试',()=>openPanel('switch'),preferSwitch?'solid':'',busy),
                !preferReset&&btn('重试',()=>runRecover('retry'),preferSwitch?'':'solid',busy),
                f.kind==='context'&&btn('重置会话并重试',()=>openPanel('reset'),'bare danger',busy),
                btn(hasOthers?'跳过并继续其余成员':'跳过并结束本轮',()=>runRecover('skip'),'bare',busy),
                btn('打开私聊',()=>privateChat(r,who,fail),'bare',busy)),
              (panel==='switch'||panel==='reset')&&div('rrFailureSwitch stack',
                sub(panel==='reset'?'将为该成员创建全新底层会话（保留群记录与交付文件），可沿用原模型或改用其他模型：':'选择新模型后将自动切换该成员模型，并立即继续刚才的发言：'),
                models.length>0&&field('选择模型',select(selected?keyOf(selected):'',models.map(x=>[keyOf(x),`${x.model} · ${x.provider}${keyOf(x)===currentKey?'（当前）':''}`]),k=>{const x=models.find(v=>keyOf(v)===k);if(x){setPicked(x);setEffort(x.efforts?.includes(effort)?effort:'')}},'切换模型')),
                selected?.efforts?.length>0&&field('推理强度',select(effort,[['','自动'],...selected.efforts.map(x=>[x,x])],setEffort,'推理强度')),
                row(panel==='reset'
                  ?btn('确认重置并重试',handleReset,'solid',busy)
                  :btn('确认切换并重试',()=>selected&&runRecover('switchModel',{provider:selected.provider,model:selected.model,effort:effort||''}),'solid',busy||!selected),
                  btn('取消',()=>setPanel(''),'bare',busy)))),
            !activeFailure&&who&&!who.removed&&div('row rrFailureActions',btn('打开私聊查看',()=>privateChat(r,who,fail),'bare',busy)));
        }
        const lookupLabels={history:'查询历史',history_search:'搜索历史',history_around:'查看前后文',history_read:'读取原文页',history_unread:'查看未读',history_updates:'查看新消息',memory:'共同记忆',work:'工作交接',revisions:'方案版本',files:'查找文件',file:'读取文件页',image_read:'查看图片',document_read:'读取文档',file_versions:'文件版本',file_compare:'版本对比',recall:'关联历史',knowledge:'长期记忆',briefing:'变化简报',evidence:'公开证据'};
        const MessageRow=memo(function MessageRow({message:m,roomMeta,failureRoom,workspaceId,who,fileById,pinned,flashed,pub,locked,busy,models,run,act,confirm,fail,actions}){
          const isFailure=m.status==='error'&&Boolean(m.failure);
          const mine=m.author==='user',system=m.author==='system'&&!isFailure;
          const displayName=mine?'你':(who?.name||m.failure?.memberName||m.name);
          const attached=useMemo(()=>(m.fileIds||[]).map(fid=>fileById.get(fid)),[m.fileIds,fileById]);
          const refs=useMemo(()=>attached.filter(f=>f?.kind==='reference'),[attached]);
          const autoShare=refs.length>0&&refs.length===attached.length&&refs.every(f=>f.seq===m.seq)&&m.text==='共享文件：'+refs.map(f=>f.name).join('、');
          return h('article',{'data-seq':m.seq,className:'msg'+(mine?' mine':'')+(flashed?' flash':'')},
            who?(who.removed?avatar(displayName):face(roomMeta,who,fail,actions.view)):(isFailure?avatar(displayName):null),
            div('grow',row(pub&&who&&!who.removed?btn(displayName,()=>actions.mention(who),'bare accent',busy,{title:'@'+who.name}):h('strong',null,displayName),who?.removed&&sub('已退出'),sub(time(m.at)+' · #'+m.seq),pinned&&icon('pin',13)),
              m.replyTo&&btn('回复 #'+m.replyTo,()=>actions.find(m.replyTo),'bare accent'),
              isFailure
                ?h(FailureCard,{message:m,room:failureRoom,who,models,run,act,busy:busy||roomMeta.archived,confirm,fail})
                :!autoShare&&(system?sub(m.text):pub&&who&&m.turn!=null?replyBody(m.text,{workspaceId,roomId:roomMeta.id,seq:m.seq,share:roomMeta.archived?null:actions.shareImage}):markdown(m.text)),
              m.mention&&sub(`定向给 @${m.mention}`),
              mine&&m.intent==='opinion'&&sub('仅记录'),
              mine&&m.intent==='collect'&&sub('暂存资料'),
              refs.length>0&&div('rrResults rrReferences',div('rrDocuments',...refs.map(file=>h(ReferenceCard,{key:file.id,room:roomMeta,file})))),
              ...attached.map((file,i)=>{
                if(file?.kind==='reference')return null;
                const k=m.fileIds[i],filename=file?.name;
                return /\.(png|jpe?g|gif|webp)$/i.test(filename||'')?h(ChatImage,{key:k,id:k,workspaceId,roomId:roomMeta.id,alt:filename}):btn('附件 · '+(filename||'不可用'),actions.upload,'bare accent',false,{key:k});
              }),
              m.lookups?.length>0&&h('details',null,h('summary',null,`查阅群资料 · ${m.lookups.length} 次`),m.lookups.map(({kind,seqs},i)=>h('div',{className:'sub',key:i},lookupLabels[kind]||kind,' · ',seqs.length?seqs.map(n=>'#'+n).join('、'):'没有匹配记录'))),
              m.tools?.length>0&&h('details',null,h('summary',null,`执行记录 · ${m.tools.length} 条`),sub('工具返回不代表验证通过。'),m.tools.map((s,i)=>h('div',{className:'sub',key:i},String(s))),who&&!who.removed&&isDmId(m.output?.sessionId||m.originSession||who.sessionId)&&btn('查看原生工具与文件',()=>openMemberTools(m.output?.sessionId||m.originSession||who.sessionId),'bare accent')),
              m.sourceSeq&&btn('关联执行 #'+m.sourceSeq,()=>actions.find(m.sourceSeq),'bare accent'),
              pub&&m.output&&h(TurnFiles,{key:m.output.inputId,message:m,workspaceId,roomId:roomMeta.id,anchorId:roomMeta.anchorId}),
              div('row mini',h(CopyAction,{text:isFailure?(m.failure.raw||m.text):m.text,fail}),pub?h(Fragment,null,
                !isFailure&&btn('引用',()=>actions.quote(m.seq),'bare',locked||roomMeta.archived),
                !isFailure&&btn(pinned?'取消固定':'固定',()=>actions.pin(m.seq),'bare',busy||roomMeta.archived),
                !system&&!isFailure&&btn('加入群记忆',()=>actions.remember(m.seq),'bare',busy||roomMeta.archived),
                !system&&!isFailure&&btn('交给成员',()=>actions.delegate(m.seq),'bare',locked||roomMeta.archived||busy),
                who&&!who.removed&&btn('@'+who.name,()=>actions.mention(who),'bare',locked||roomMeta.archived)):
                !isFailure&&btn('分享至群聊',()=>actions.sharePublic(m),'bare',busy||roomMeta.archived))));
        });
        const MessageList=memo(function MessageList({list,limit,hasStreams,onLoadMore,pub,roomMeta,fullRoom,workspaceId,memberById,fileById,pinSet,flash,locked,busy,models,run,act,confirm,fail,actions,emptyView}){
          const visibleList=useMemo(()=>list.slice(-limit),[list,limit]);
          return h(Fragment,null,
            list.length>limit&&btn('加载更早记录',onLoadMore),
            !list.length&&!hasStreams&&emptyView,
            ...visibleList.map(m=>{
              const isFailure=m.status==='error'&&Boolean(m.failure);
              const who=memberById.get(isFailure?m.failure.memberId:m.author);
              return h(MessageRow,{
                key:m.seq,message:m,roomMeta,
                failureRoom:isFailure?fullRoom:null,
                workspaceId,who,fileById,
                pinned:pinSet.has(m.seq),
                flashed:flash===m.seq,
                pub,locked,busy,
                models:isFailure?models:null,
                run:isFailure?run:null,
                act,confirm,fail,actions,
              });
            }));
        });
        const LiveStreams=memo(function LiveStreams({streams,roomMeta,memberById,fail,onView}){
          if(!streams.length)return null;
          return h(Fragment,null,...streams.map(x=>{
            const who=memberById.get(x.id);
            return h('article',{key:'live'+x.id,className:'msg'},
              who&&face(roomMeta,who,fail,onView),
              div('grow',row(title(who?.name||'历史成员'),sub(x.activity?'正在调用 '+x.activity:'思考中…'),x.activity&&isDmId(who?.sessionId)&&btn('查看原生工具',()=>openMemberTools(who.sessionId),'bare accent')),markdown(x.text,true)));
          }));
        });
        const ChatComposer=memo(function ChatComposer({ws,room:r,channel,id,pub,keyId,members,memberById,fileById,live,run,busy,locked,cannot,isolated,opinionOnly,collecting,collectChecked,awaitingHumanIsolated,isolatedRunning,reply,quote,files,attach,act,confirm,fail,setSendMode,talk,onSent,composerApi}){
          const picker=ref(null),box=ref(null),sending=ref(false);
          const [staging,setStaging]=state(false),[sendError,setSendError]=state('');
          const [text,edit]=state(()=>drafts.get(keyId)||'');
          const [tool,setPolicy]=state(null),[picking,expand]=state(false),[queued,queue]=state([]);
          const policy=tool??r.settings.defaultPolicy??'project';
          const resetOptions=useCallback(()=>{setPolicy(null);expand(false)},[]);
          effect(()=>{
            edit(drafts.get(keyId)||'');
            setSendError('');setPolicy(null);expand(false);queue([]);
            box.current?.focus();
          },[keyId]);
          const head=text.trimStart(),names=['all',...members.map(m=>m.handle)].sort((a,b)=>b.length-a.length);
          const picked=[];
          let rest=head.replace(/^(?:请|麻烦|请让|让|这次只让|麻烦你)\s*(?=[@＠])/u,'');
          while(/^[@＠]/u.test(rest)){
            const n=names.find(n=>rest.slice(1).toLowerCase().startsWith(n.toLowerCase())&&!/[a-z0-9_-]/i.test(rest[n.length+1]||''));
            if(!n)break;
            picked.push(n.toLowerCase());rest=rest.slice(n.length+1);
            if(/^\s*、\s*[^@＠\s]/u.test(rest))rest='@'+rest.replace(/^\s*、\s*/u,'');
            else rest=rest.replace(/^[\s,，:：、]+/u,'').replace(/^[和与及跟]\s*(?=[@＠])/u,'');
          }
          const parsed=picked.length?head.slice(0,head.length-rest.length):'';
          const bodyPicked=[];
          const cleanedBody=rest.replace(/```[\s\S]*?```/g,'\n').replace(/~~~[\s\S]*?~~~/g,'\n').replace(/`[^`\n]*`/g,' ');
          for(const rawLine of cleanedBody.split(/\r?\n/)){
            if(rawLine.trimStart().startsWith('>'))continue;
            for(let i=0;i<rawLine.length;i++){
              const ch=rawLine[i];
              if(ch!=='@'&&ch!=='＠')continue;
              if(i>0&&(rawLine[i-1]==='\\'||/[a-zA-Z0-9._-]/.test(rawLine[i-1])))continue;
              const subRest=rawLine.slice(i+1);
              const hit=names.find(n=>subRest.toLowerCase().startsWith(n.toLowerCase())&&!/[a-z0-9_-]/i.test(subRest[n.length]||''));
              if(!hit)continue;
              bodyPicked.push(hit.toLowerCase());
              i+=hit.length;
            }
          }
          const leadingHandles=[...new Set(picked)];
          const handles=[...new Set([...picked,...bodyPicked])];
          const change=v=>{setSendError('');edit(v);if(v)drafts.set(keyId,v);else drafts.delete(keyId)};
          const inAll=m=>!m.muted;
          function pickHandle(handle){
            const keyH=handle.toLowerCase();
            if(keyH&&keyH!=='all'&&!leadingHandles.includes(keyH)&&bodyPicked.includes(keyH)){box.current?.focus();return}
            const selected=[...new Set(leadingHandles.flatMap(n=>n==='all'?members.filter(inAll).map(m=>m.handle.toLowerCase()):[n]))];
            const next=!keyH?[]:keyH==='all'?(leadingHandles.includes('all')?[]:['all']):toggle(selected,keyH);
            const rawTail=text.trimStart().slice(parsed?.length||0);
            const tail=/^[@＠]\s*$/u.test(rawTail)?'':rawTail;
            change(next.map(n=>'@'+(members.find(m=>m.handle.toLowerCase()===n)?.handle||n)+' ').join('')+tail);
            box.current?.focus();
          }
          function mention(m){if(!handles.includes(m.handle.toLowerCase()))pickHandle(m.handle);else box.current?.focus()}
          const hasInput=!!(text.trim()||files.length||queued.length);
          const isPrivateCmd=pub&&!r.archived&&text.trimStart().startsWith('/private');
          const rank=k=>['chat','inspect','project'].indexOf(k);
          const ceiling=r.toolCeiling??'project';
          const restriction=k=>rank(k)>rank(ceiling)?'群限制':'';
          const textMode=pub&&!live&&!opinionOnly?previewFileMode(text,r):'project';
          const baseCap=live&&r.live?.length?run.access:policy;
          const effective=Object.keys(levels).reverse().find(k=>rank(k)<=rank(baseCap)&&rank(k)<=rank(ceiling)&&rank(k)<=rank(textMode))||'chat';
          const textDowngraded=pub&&!live&&!opinionOnly&&hasInput&&rank(textMode)<Math.min(rank(policy),rank(ceiling));
          function stage(items,entries){
            if(!pub||cannot||opinionOnly)return;
            let added;
            try{added=draftFiles(items,entries)}catch(err){setSendError(err.message);return}
            setSendError('');
            queue(old=>[...old,...added]);box.current?.focus();
          }
          composerApi.current={
            keyId,
            mention,pickHandle,stage,setPolicy,expand,
            focus:()=>box.current?.focus(),
            closePicker:()=>{if(picking){expand(false);return true}return false},
            appendQuote:(qText,asQuoteBlock=false)=>{
              const k=[ws.id,r.id,'public',''].join(':');
              const formatted=asQuoteBlock?qText.split('\n').map(s=>'> '+s).join('\n')+'\n':qText;
              const v=[drafts.get(k),formatted].filter(Boolean).join('\n');
              drafts.set(k,v);
              if(keyId===k)edit(v);
              box.current?.focus();
            },
          };
          async function prepareAttachments(){
            if(!queued.length)return [];
            if(!pub)throw Error('私聊不能自动携带群资料');
            const uploads=queued.filter(f=>!f.hostPath),copies=uploads.filter(documentCopy);
            const limits=r.imageLimits,images=uploads.filter(isImageFile);
            if(images.length>limits?.maxImagesPerMessage)throw Error(`已选择 ${images.length} 张图片，DSH 每条消息最多 ${limits.maxImagesPerMessage} 张，请分批发送。`);
            const large=images.find(f=>f.size>limits?.maxImageBytes);
            if(large)throw Error(`图片「${large.name}」为 ${large.size} 字节，超过 DSH 单图上限 ${limits.maxImageBytes} 字节，请压缩后发送。`);
            const bytes=images.reduce((n,f)=>n+f.size,0);
            if(bytes>limits?.maxMessageImageBytes)throw Error(`图片合计 ${bytes} 字节，超过 DSH 每条消息上限 ${limits.maxMessageImageBytes} 字节，请分批发送。`);
            if(copies.length&&!await confirm('发送文档副本到群聊？',copies.map(f=>f.name).join('\n')+'\n将加密保存完整文件（包括隐藏表格）。只分享位置请改用群文件中的相对路径。'))return null;
            return Promise.all(uploads.map(f=>readImageFile(f,documentCopy(f)?'document':'image')));
          }
          async function startCollected(){
            if(busy||sending.current||live||r.archived)return;
            const prior=text;
            sending.current=true;setStaging('正在启动讨论…');setSendError('');
            let value;
            try{
              const attachments=await prepareAttachments();if(!attachments)return;
              value=await act('start',{text:withDraftPaths(text,queued),fileIds:files,attachments,targets:handles.length?handles:undefined,isolated,toolPolicy:policy});
            }catch(err){setSendError(err.message)}finally{sending.current=false;setStaging(false);requestAnimationFrame(()=>box.current?.focus())}
            if(!value)return;
            resetOptions();queue([]);
            if(drafts.get(keyId)===prior)change('');
            onSent();
          }
          async function send(){
            if(busy||sending.current||(!text.trim()&&!files.length&&!queued.length)||r.archived||locked)return;
            const prior=text;
            if(isPrivateCmd){
              const handle=text.trimStart().slice(8).trim().replace(/^[@＠]/,'').split(/\s+/)[0];
              const m=handle?members.find(x=>x.handle.toLowerCase()===handle.toLowerCase()):null;
              if(!m)return fail('消息尚未公开。请点击目标成员头像进入私聊。');
              if(await confirm(`转到 ${m.name} 私聊？`,'不会公开或自动转发，群内文字草稿将清空。请在私聊中单独输入内容。')){
                if(drafts.get(keyId)===prior)change('');
                await privateChat(r,m,fail);
              }
              return;
            }
            if(pub&&opinionOnly){
              if(files.length||queued.length||reply)return fail('仅记录只支持纯文字，请先移除引用或附件');
              const sent=await act('opinion',{text});
              if(sent){resetOptions();if(drafts.get(keyId)===prior)change('');onSent(true)}
              return;
            }
            if(collecting&&reply)return fail('暂存不包含引用，请先开始讨论或取消暂存再交接。');
            sending.current=true;setStaging('准备发送…');setSendError('');
            let value;
            try{
              const attachments=await prepareAttachments();if(!attachments)return;
              setStaging(collecting?'正在保存资料…':'正在发送…');
              if(collecting){
                value=await act('collect',{text:withDraftPaths(text,queued),fileIds:files,attachments});
              }else{
                value=await act('send',{text:withDraftPaths(text,queued),channel,targets:pub?undefined:[id],replyTo:reply||undefined,fileIds:files,attachments,...(pub?{isolated,toolPolicy:policy}:{})});
              }
            }catch(err){setSendError(err.message)}finally{sending.current=false;setStaging(false);requestAnimationFrame(()=>box.current?.focus())}
            if(!value)return;
            if(!collecting)resetOptions();
            queue([]);
            if(drafts.get(keyId)===prior)change('');
            onSent();
          }
          const dropdown=e=>{
            if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();send()}
          };
          const suggestions=pub&&text.match(/(?:^|[^a-zA-Z0-9._-])[@＠]([^\s@＠]*)$/u);
          const showSuggestions=suggestions&&!members.some(m=>m.handle.toLowerCase()===suggestions[1].toLowerCase())&&!/^all$/i.test(suggestions[1]);
          const query=(suggestions?.[1]??'').toLowerCase();
          const activeParticipants=members.filter(m=>!m.muted&&m.participate!==false);
          const mutedMentions=handles.filter(x=>x!=='all').map(x=>members.find(m=>m.handle.toLowerCase()===x)).filter(m=>m?.muted);
          const downgradeNote=textDowngraded?` 已因消息内容自动收紧为「${levels[effective]}」。`:'';
          const isolatedCutText=r.isolation?.active?`（历史停留在 #${r.isolation.cut}，取消后恢复读取期间历史）`:'（独立作答，互不可见）';
          const routeHint=isPrivateCmd?'请点击成员头像进入私聊'
            :opinionOnly?'仅记录到群聊，不通知任何成员（手动取消后恢复正常发送）。'
            :collecting?'暂存文字或文件资料，暂不召集成员；完成后点「开始讨论」（手动取消后退出暂存模式）。'
            :awaitingHumanIsolated?'独立作答持续隔离中：可直接发送新消息，成员历史仍停留在开启前。'
            :isolatedRunning?'当前独立作答尚未结束，请等待完成或先停止。'
            :mutedMentions.length?`点名包含已静音成员（${mutedMentions.map(m=>'@'+m.name).join('、')}），请先取消静音或调整点名。`
            :handles.includes('all')?`送达全部未静音成员（${members.filter(inAll).length} 位），各自决定是否发言${isolated?isolatedCutText:''}。${downgradeNote}`
            :handles.length?`送达 ${handles.map(x=>'@'+(members.find(m=>m.handle.toLowerCase()===x)?.name||x)).join('、')}${isolated?isolatedCutText:''}。${downgradeNote}`
            :`未写 @：送达全部参与成员（${activeParticipants.length} 位），各自判断是否发言${isolated?isolatedCutText:''}。${downgradeNote}`;
          const policyPanel=picking==='policy'&&pub&&!locked&&!opinionOnly&&div('rrChoices',
            row(title(live&&r.live?.length?'当前讨论的工具权限':'本条工具权限上限'),grow(),ib('close','关闭权限',()=>expand(false))),
            live&&r.live?.length?sub('当前范围：'+(levels[effective]||'受限')+'。成员发言中不可扩大权限。'):row(...Object.entries(levels).map(([k,label])=>{
              const reason=restriction(k);
              return btn(reason?label+' · '+reason:label,()=>{setPolicy(k);expand(false)},effective===k?'sel':'bare',!!reason,{key:k,'aria-pressed':effective===k});
            })),sub(policyTips[effective]||'工具受限'),textDowngraded&&sub('当前输入内容触发只读/仅聊天保护，发送时将按「'+levels[effective]+'」执行。'),!(live&&r.live?.length)&&sub('只限制本次交流，不改变群默认权限或成员个人上限。'));
          function sendChoice(label,hint,selected,update,disabled=false){
            return h('label',{title:hint},h('input',{type:'checkbox',checked:!!selected,disabled:busy||!!staging||r.archived||disabled,'aria-description':hint,onChange:e=>{expand(false);update(e.target.checked)}}),label);
          }
          const sendChoices=pub&&!r.archived&&h('div',{className:'rrSendChoices',role:'group','aria-label':'发送模式选项'},
            sendChoice(r.isolation?.active?`独立作答（#${r.isolation.cut} 前）`:'独立作答',r.isolation?.active?`历史已冻结在 #${r.isolation.cut} 之前；期间不读新历史，手动取消后恢复读取`:'开启后成员历史停留在开启之前，不读开启期间历史，直到手动取消',isolated,v=>setSendMode(v?'isolated':'')),
            sendChoice('仅记录',r.collecting?'请先开始讨论或取消暂存':'写入群聊，不通知任何成员；保持勾选直到手动取消',opinionOnly,v=>setSendMode(v?'opinion':''),!!r.collecting),
            sendChoice('暂存多段资料',live?'讨论进行中；保持勾选，讨论结束后继续暂存资料':'先保存多段资料，点「开始讨论」统一发出；保持勾选直到手动取消',collectChecked,v=>setSendMode(v?'collect':'')));
          return h(Fragment,null,
            pub&&r.collecting&&div('row rrRecap',
              h('span',{className:'grow'},`已暂存 ${r.collecting.seqs?.length||0} 段资料（未召集成员）`),
              btn('开始讨论',startCollected,'solid',busy||live),
              btn('取消暂存',()=>act('cancelCollect'),'bare danger',busy)),
            r.archived?btn('解除归档',()=>act('settings',{patch:{archived:false}}),'',busy):div('compose',
              reply&&row(sub('引用 #'+reply),ib('close','取消引用',()=>quote(null)),pub&&!collecting&&!opinionOnly&&leadingHandles.length>0&&!rest.trim()&&!files.length&&!queued.length&&sub('发送后请所选成员阅读并回应这条引用，可补充具体要求。')),
              pub&&div('chips',...files.map(k=>btn((fileById.get(k)?.name||'附件')+' ×',()=>attach(toggle(files,k)),'sel',busy,{key:k}))),
              !picking&&showSuggestions&&div('row suggest',...['all',...members.map(m=>m.handle)].filter(s=>s.toLowerCase().includes(query)).map(s=>btn('@'+s,()=>{change(text.slice(0,-suggestions[1].length-1)+'@'+s+' ');box.current.focus()},'bare accent',false,{key:s})),
                ...r.files.filter(f=>f.name.toLowerCase().includes(query)).slice(-8).map(f=>btn('文件 · '+f.name,()=>{attach([...new Set([...files,f.id])]);change(text.slice(0,-suggestions[1].length-1));box.current.focus()},'bare',false,{key:f.id}))),
              queued.length>0&&div('staged',...queued.map((f,i)=>h(Attachment,{key:i+f.name,file:f,remove:()=>{if(!sending.current){setSendError('');queue(queued.filter((_,j)=>i!==j))}}})),queued.some(f=>!f.hostPath&&isImageFile(f))&&sub('图片随群聊加密保存'+(r.imageLimits?.maxImagesPerMessage!=null?` · DSH 每条最多 ${r.imageLimits.maxImagesPerMessage} 张`:''))),
              area(text,change,collecting?'输入要暂存的资料段…':live?'随时补充消息，或 @ 指定成员…':pub?'输入消息（不写 @ 由全员接收并自主判断）…':'输入单聊消息…',{ref:box,rows:2,className:'draft',disabled:!pub&&cannot,onKeyDown:dropdown,maxLength:64000,'aria-label':'消息',onPaste:e=>{if(pub&&!cannot&&!opinionOnly&&e.clipboardData.files.length){e.preventDefault();stage(e.clipboardData.files,e.clipboardData.items)}}}),
              pub&&picking==='members'&&div('sendOptions',btn('全体参与成员',()=>pickHandle(''),!handles.length?'sel':'',cannot),btn('@all',()=>pickHandle('all'),handles.includes('all')?'sel':'',cannot),
                ...members.map(m=>{const on=handles.includes(m.handle.toLowerCase())||handles.includes('all')&&inAll(m);return btn('@'+m.name+(m.muted?' · 静音':m.participate===false?' · 仅@':''),()=>pickHandle(m.handle),on?'sel':'',cannot||(!on&&m.muted),{key:m.id,'aria-pressed':on})}),
                reply&&btn('请复查',()=>{const body=text.trimStart().slice(parsed?.length||0);change((parsed?.trim()||'')+(parsed?' ':'')+'请对照原始要求复查引用的内容，列出问题、依据和未验证项。'+(body?'\n'+body:''));setPolicy(policy==='chat'?'chat':'inspect');expand(false);box.current?.focus()},'bare accent',cannot||!handles.length,{title:'选择成员后生成复查草稿，不自动发送'}),grow(),btn('完成',()=>expand(false),'accent')),
              staging&&sub(staging),!staging&&sendError&&sub(sendError),
              policyPanel,
              pub&&hasInput&&!staging&&!sendError&&!policyPanel&&h('div',{className:'routeHint',role:'status'},routeHint),
              sendChoices,
              div('toolbar',pub&&!opinionOnly&&h(Fragment,null,h('input',{ref:picker,type:'file',multiple:true,hidden:true,style:{display:'none'},onChange:e=>{stage(e.target.files);e.target.value=''}}),ib('plus','添加附件',()=>picker.current?.click(),'bare',cannot)),
                pub&&!locked&&!opinionOnly&&btn('@',()=>expand(picking==='members'?false:'members'),'bare',cannot,{'aria-label':'指定成员','aria-expanded':picking==='members'}),
                pub&&!locked&&!opinionOnly&&btn((levels[effective]||'受限')+(textDowngraded?' · 已收紧':'')+' ▾',()=>expand(picking==='policy'?false:'policy'),'bare modeChip'+(effective==='project'&&!textDowngraded?' sel':''),busy||!!staging,{title:effective==='project'&&!textDowngraded?'当前为「允许执行」（可读写工作区与调用原生工具），点击可切为只读检查或仅聊天':undefined,'aria-expanded':picking==='policy','aria-label':'工具权限：'+(levels[effective]||'受限')+(textDowngraded?'（已因消息内容收紧）':effective==='project'?'（可随时切为只读检查或仅聊天）':'')}),
                !pub&&btn('返回群聊',()=>talk('public'),'bare',busy),grow(),ib('send',opinionOnly?'仅记录':collecting?'保存资料':live?'发送补充':'发送',send,'solid',cannot||!hasInput))));
        });
        function Chat(props){
          const {ws,room:r,busy,act,fail,confirm,notify,source,clearSource,toggleRail}=props;
          const [tab,open]=state(''),[person,choose]=state(''),[ch,scope]=state({channel:'public'});
          const [reply,quote]=state(null),[files,attach]=state([]),[limit,show]=state(75),[flash,mark]=state(null),[jump,locate]=state(null);
          const scroll=ref(null),bottom=ref(true),composerApi=ref(null),[fresh,more]=state(false);
          const {channel,id}=ch, pub=channel==='public',key=[ws.id,r.id,channel,id].join(':');
          const memberById=useMemo(()=>{const map=new Map();for(const m of r.members)map.set(m.id,m);return map},[r.members]);
          const members=useMemo(()=>r.members.filter(m=>!m.removed),[r.members]);
          const fileById=useMemo(()=>{const map=new Map();for(const f of r.files)map.set(f.id,f);return map},[r.files]);
          const pinSet=useMemo(()=>new Set(r.pins||[]),[r.pins]);
          const by=useCallback(k=>memberById.get(k),[memberById]);
          const name=useCallback(k=>memberById.get(k)?.name||'历史成员',[memberById]);
          const roomMeta=useMemo(()=>({id:r.id,workspaceId:r.workspaceId,anchorId:r.anchorId,archived:r.archived,name:r.name}),[r.id,r.workspaceId,r.anchorId,r.archived,r.name]);
          const run=r.run,live=active(r);
          const pending=useMemo(()=>(r.invites||[]).filter(i=>i.status==='pending'),[r.invites]);
          const activeJobs=useMemo(()=>(r.jobWatches||[]).filter(w=>w.status==='active'),[r.jobWatches]);
          const memberJobs=r.memberJobs||[];
          const runningMemberJobs=useMemo(()=>memberJobs.filter(j=>j.status==='running'||j.status==='stopping'),[memberJobs]);
          const list=useMemo(()=>r.messages.filter(m=>m.channel===channel&&(pub||m.target===id||m.author===id)),[r.messages,channel,pub,id]);
          const streams=useMemo(()=>(r.live||[]).filter(x=>x.channel===channel&&(pub||x.id===id)),[r.live,channel,pub,id]);
          const previews=streams.map(x=>x.text?.length||0).join(',');
          const sendMode=r.sendMode||(r.isolation?.active?'isolated':r.collecting?'collect':'');
          const isolated=sendMode==='isolated',opinionOnly=sendMode==='opinion',collectChecked=sendMode==='collect'||Boolean(r.collecting);
          const [memorySource,rememberFrom]=state(null);
          const [dismissed,dismiss]=state(null);
          const completed=pub&&!r.archived&&!activeJobs.length&&!runningMemberJobs.length&&run?.channel==='public'&&run.status==='done'&&dismissed!==run.id;
          const collecting=Boolean(pub&&!live&&collectChecked);
          const [goalSource,setGoalSource]=state(null);
          const goalDraft=tab==='goal'?goalSource:null;
          const setSendMode=useCallback(mode=>act('setSendMode',{mode}),[act]);
          const awaitingHumanIsolated=Boolean(live&&run?.isolated&&((run.status==='paused'&&run.awaitingHuman)||(run.persistentIsolation&&run.status==='waiting'))&&!(r.live?.length>0));
          const isolatedRunning=Boolean(live&&run?.isolated&&!awaitingHumanIsolated);
          const locked=Boolean(live&&!opinionOnly&&(!pub||run.legacyFiles||run.channel!=='public'||run.status==='stopping'||isolatedRunning));
          const cannot=busy||r.archived||(!pub&&by(id)?.removed)||!members.length||locked;
          const talk=useCallback((nextChannel,nextId)=>{
            if(busy)return;
            scope({channel:nextChannel,id:nextId});open('');quote(null);attach([]);show(75);bottom.current=true;more(false);
          },[busy]);
          const view=useCallback((t,m)=>{open(t);if(m)choose(m.id)},[]);
          const find=useCallback(seq=>{
            const i=list.findIndex(m=>m.seq===seq);if(i<0)return fail('当前会话中没有此消息');
            bottom.current=false;show(n=>Math.max(n,list.length-i+8));locate({seq});open('');
          },[list,fail]);
          effect(()=>{
            const anchor=r.anchorId;
            const receive=a=>{
              if(a.channel)talk(a.channel,a.id);
              if(a.files||a.quote||a.seq){
                if(!pub)talk('public');
                if(a.files)attach(a.files);
                if(a.quote)composerApi.current?.appendQuote(a.quote,false);
                if(a.seq){bottom.current=false;show(r.messages.length);locate({seq:a.seq})}
              }
            };
            events.set(anchor,receive);if(pendingActions.has(anchor)){receive(pendingActions.get(anchor));pendingActions.delete(anchor)}
            return ()=>events.delete(anchor);
          },[r.rev,key,talk,pub]);
          effect(()=>{if(!jump)return;const node=scroll.current?.querySelector(`[data-seq="${jump.seq}"]`);node?.scrollIntoView({block:'center'});mark(jump.seq);const t=setTimeout(()=>{mark(null);locate(null)},2200);return ()=>clearTimeout(t)},[jump]);
          React.useLayoutEffect(()=>{if(bottom.current&&scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight},[!!tab,limit]);
          effect(()=>{if(!scroll.current)return;if(bottom.current){scroll.current.scrollTop=scroll.current.scrollHeight;more(false)}else more(true)},[list.length,previews,key]);
          effect(()=>{if(pub)seen.set(r.id,list.at(-1)?.seq||0)},[r.id,pub,list.length]);
          const ctl=useCallback((command,data)=>act('control',{command,runId:run?.id,controlEpoch:run?.controlEpoch||0,...data}),[act,run?.id,run?.controlEpoch]);
          const upload=useCallback(()=>open('files'),[]);
          const onSent=useCallback((keepAttachments=false)=>{
            bottom.current=true;
            if(!keepAttachments){quote(null);attach([])}
            if(limit>100)show(75);
          },[limit]);
          const onLoadMore=useCallback(()=>{
            const n=scroll.current;if(!n)return;
            const old=n.scrollHeight;
            show(l=>l+100);
            requestAnimationFrame(()=>{if(scroll.current)scroll.current.scrollTop+=scroll.current.scrollHeight-old});
          },[]);
          const actionsRef=ref(null);
          actionsRef.current={
            mention:who=>composerApi.current?.mention(who),
            find,
            quote:seq=>{quote(seq);composerApi.current?.focus()},
            pin:seq=>act('pin',{seq}),
            remember:seq=>{rememberFrom(seq);open('memory')},
            delegate:async seq=>{
              if(r.collecting)return fail('请先开始讨论或取消已有暂存，再交给成员。');
              if((opinionOnly||collectChecked)&&!await setSendMode(''))return;
              if(composerApi.current?.keyId!==key)return;
              quote(seq);composerApi.current?.expand('members');composerApi.current?.focus();
            },
            sharePublic:async m=>{if(await confirm('公开这条单聊消息？',m.text))act('share',{seq:m.seq},'已发布至群聊')},
            shareImage:async(imgName,base64)=>{if(await confirm('公开保存这张图片？',imgName+' · 群成员可查询和对比该副本。'))await act('shareReference',{image:{name:imgName,base64}},'已保存至群文件')},
            upload,view,
          };
          const actions=useMemo(()=>({
            mention:who=>actionsRef.current.mention(who),
            find:seq=>actionsRef.current.find(seq),
            quote:seq=>actionsRef.current.quote(seq),
            pin:seq=>actionsRef.current.pin(seq),
            remember:seq=>actionsRef.current.remember(seq),
            delegate:seq=>actionsRef.current.delegate(seq),
            sharePublic:m=>actionsRef.current.sharePublic(m),
            shareImage:(n,b)=>actionsRef.current.shareImage(n,b),
            upload:()=>actionsRef.current.upload(),
            view:(t,m)=>actionsRef.current.view(t,m),
          }),[]);
          const sideProps={...props,open,view,by,name,members,person:by(person),talk,list,find,files,attach,pub,live,pending,ctl,goalDraft,memorySource,clearGoalDraft:()=>setGoalSource(null)};
          const pendingInboxIds=useMemo(()=>Object.entries(r.inboxes||{}).filter(([,v])=>v?.length>0).map(([k])=>k),[r.inboxes]);
          const defaultEffective=useMemo(()=>{
            const rank=k=>['chat','inspect','project'].indexOf(k);
            const cap=r.settings.defaultPolicy??'project',ceil=r.toolCeiling??'project';
            return Object.keys(levels).reverse().find(k=>rank(k)<=rank(cap)&&rank(k)<=rank(ceil))||'chat';
          },[r.settings.defaultPolicy,r.toolCeiling]);
          const emptyView=useMemo(()=>div('center',div('stack groupEmpty',h('h2',null,pub?r.name:`与 ${name(id)} 交流`),
            sub(pub?'直接发消息即可由全体参与成员自主判断回应；消息中写 @ 则只发给指定成员；点头像私聊。':'仅在你选择分享时将这条消息发布到群聊。'),
            pub&&div('hint row',div('grow',defaultEffective==='project'?h(Fragment,null,'当前工具权限为「',h('strong',{className:'accent'},'允许执行'),'」（可读写工作区并调用成员原生工具）；若仅讨论或粘贴外部材料，可先切换为只读检查。'):`当前工具权限：${levels[defaultEffective]||'受限'}`),defaultEffective==='project'&&btn('切为只读检查',()=>composerApi.current?.setPolicy('inspect'),'bare accent',busy),btn('切换权限',()=>composerApi.current?.expand('policy'),'bare',busy)),
            pub&&div('row emptyPeople',...members.map(m=>h('div',{className:'tile',key:m.id},face(roomMeta,m,fail,view),btn('@'+m.name,()=>composerApi.current?.pickHandle(m.handle),'caption',false,{title:'@ '+m.name}))),div('tile',btn('＋',()=>view('add'),'tileAdd',false,{'aria-label':'添加成员'}),sub('添加'))))),[pub,r.name,id,name,defaultEffective,busy,members,roomMeta,fail,view]);
          const jumpToBottom=useCallback(()=>{
            bottom.current=true;
            more(false);
            if(limit>100)show(75);
            else if(scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;
          },[limit]);
          const handleScroll=useCallback(e=>{
            const n=e.currentTarget;
            const gap=n.scrollHeight-n.clientHeight-n.scrollTop;
            bottom.current=gap<55;
            if(bottom.current){
              more(false);
              if(gap<12&&limit>120&&!jump)show(75);
            }
          },[limit,jump]);
          return h('div',{className:'rrSplit'+(tab?' hasPanel':''),onKeyDown:e=>{if(e.key==='Escape'&&!e.target.closest('dialog')){if(!composerApi.current?.closePicker())open('')}},
            onDragOver:e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()},
            onDrop:e=>{if(e.defaultPrevented||!e.dataTransfer.files.length)return;e.preventDefault();composerApi.current?.stage(e.dataTransfer.files,e.dataTransfer.items)}},
            h(ChatColumn,null,div('bar',!pub&&ib('back','回到群聊',()=>talk('public')),
              div('grow',h('h3',{className:'cut'},pub?`${r.name} (${members.length})`:`${name(id)} · ${channels[channel]}`),h('div',{className:'sub cut',title:ws.path},ws.title+' / '+(r.archived?'已归档':pub?['群内公开',r.settings.subject].filter(Boolean).join(' · '):r.name))),
              pub&&(memberJobs.length>0||activeJobs.length>0)&&btn(h(Fragment,null,h('span',{className:'rrJobDot '+(runningMemberJobs.length||activeJobs.length?'running':'completed')}),h('span',null,(runningMemberJobs.length||activeJobs.length)?`后台任务 ${runningMemberJobs.length+activeJobs.length}`:`后台任务 ${memberJobs.length}`)),()=>open('run'),'bare'+(runningMemberJobs.length||activeJobs.length?' accent':''),false,{title:'查看成员后台任务与自动监听详情'}),
              ib('search','查找聊天记录',()=>open('search')),pub&&ib('files','群文件',upload),ib('group','群成员与群聊信息',toggleRail)),
              pub&&r.settings.notice&&h('details',{className:'hint',style:{maxHeight:'19%',overflow:'auto'}},h('summary',{className:'cut'},'群公告 · '+r.settings.notice),r.settings.notice),
              pub&&r.migration?.needsReview&&div('note line accent',div('grow',`已自动升级至自主群聊（已备份原文件）：${r.migration.reason||'未完成状态已整理，请核对后继续。'}`),btn('知道了',()=>act('dismissMigration'),'bare accent',busy)),
              pub&&h(HistoryRail,{list,scroll,find,limit}),
              !pub&&div('hint',channel==='direct'?'沿用原会话，内容可能影响未来的公开回答。':'单独使用模型会话，不自动公开。临时会话不等于删除聊天记录。'),
              pub&&source?.quote&&div('row hint','已选中原生会话文本',btn('插入公开草稿',()=>{composerApi.current?.appendQuote(source.quote,true);clearSource()},'bare'),ib('close','放弃',clearSource)),
              h('div',{className:'scroll','data-conversation-scroll':'',ref:scroll,onScroll:handleScroll},
                div('flow',
                  h(MessageList,{list,limit,hasStreams:streams.length>0,onLoadMore,pub,roomMeta,fullRoom:r,workspaceId:ws.id,memberById,fileById,pinSet,flash,locked,busy,models:props.models,run,act,confirm,fail,actions,emptyView}),
                  h(LiveStreams,{streams,roomMeta,memberById,fail,onView:view}))),
              div('dock',div('flow',fresh&&btn('↓ 最新消息',jumpToBottom,'bare accent'),
                pub&&props.seat?.useSessionStatus&&h(MemberInteractions,{room:r,seat:props.seat}),
                pub&&pending.length>0&&btn(`有 ${pending.length} 项邀请等待确认`,()=>open('run'),'bare accent'),
                completed&&div('row rrRecap',
                  h('span',{role:'status'},'本轮交流已结束'),btn('查看详情',()=>open('run'),'bare'),grow(),
                  ib('close','关闭本轮结束提示',()=>dismiss(run.id))),
                pub&&!r.archived&&(runningMemberJobs.length>0||activeJobs.length>0)&&h(MemberJobsDock,{room:r,runningJobs:runningMemberJobs,activeWatches:activeJobs,act,busy,open,confirm,fail}),
                pub&&['blocked','ready','paused'].includes(r.goal?.status)&&btn(h(Fragment,null,icon('goal'),h('span',{className:'grow cut'},r.goal.objective),h('small',null,goalLabel(r)+' ›')),()=>open('goal'),'settingRow accent'),
                run&&(live||run.status==='failed')&&div('row rrProgress',btn(h(Fragment,null,icon('run'),h('span',{className:'cut'},[run.manualPause&&streams.length?'正在中断':states[run.status],run.isolated?'独立作答':'',...streams.map(x=>name(x.id)+' · '+(x.activity||'思考中')),pendingInboxIds.length?`待唤醒 ${pendingInboxIds.map(name).join('、')}`:'',run.autoUsed>0?`自动 ${run.autoUsed}/${run.autoLimit}`:'',run.reason].filter(Boolean).join(' · ')),'›'),()=>open('run'),'grow bare accent',false,{title:describe(run)+' · 查看协作详情'}),
                  live&&run.status==='paused'&&run.failures?.length>0&&btn('处理异常',()=>find(run.failures[0].seq),'bare accent',busy),
                  live&&run.status==='paused'&&run.limitPaused&&btn('提高上限 +20',()=>ctl('adjustAutoLimit',{autoLimit:Math.min(1000,(run.autoLimit||50)+20)}),'bare accent',busy),
                  live&&['running','paused','waiting'].includes(run.status)&&btn(run.status==='paused'?(streams.length?'正在中断…':run.failures?.length?'重试继续':run.limitPaused?'继续交流':'继续'):'暂停',()=>ctl(run.status==='paused'?'resume':'pause'),'bare',busy||Boolean(run.status==='paused'&&streams.length),{title:run.status==='paused'?'确认已有操作后继续未完成的讨论':'立即中断当前回答，保留待发言队列；不终止独立后台进程'}),
                  live&&btn('停止',()=>ctl('stop'),'bare danger',busy||run.status==='stopping',{title:'结束本次讨论并中断当前回答'})),
                h(ChatComposer,{ws,room:r,channel,id,pub,keyId:key,members,memberById,fileById,live,run,busy,locked,cannot,isolated,opinionOnly,collecting,collectChecked,awaitingHumanIsolated,isolatedRunning,reply,quote,files,attach,act,confirm,fail,setSendMode,talk,onSent,composerApi})))),
            tab&&h('aside',{className:'side stack','aria-label':tabs[tab]},div('row rrPanelTitle',tab!=='members'&&ib('back','群聊信息',()=>open('members')),title(tabs[tab]),grow(),ib('close','关闭侧栏',()=>open(''))),h(Side,{key:tab+person,...sideProps,tab})));
        }
        function Attachment({file,remove}){
          const [url,set]=state('');
          effect(()=>{if(!/^image\/(png|jpe?g|webp|gif)$/.test(file.type))return;const u=URL.createObjectURL(file);set(u);return ()=>URL.revokeObjectURL(u)},[file]);
          if(file.hostPath){
            const hint=file.hostPath+'\n发送后群内可见完整本机路径，不上传原件';
            const glyph=file.directory?icon('files',16):h('svg',{width:16,height:16,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeLinecap:'round','aria-hidden':true},h('rect',{x:3.5,y:2.5,width:9,height:11,rx:1.5}),h('path',{d:'M6 6h4'}));
            return h('span',{className:'rrPathRef',title:hint},glyph,h('span',{className:'cut',dir:'auto'},file.name),
              btn(icon('close',14),remove,'bare',false,{title:'移除引用','aria-label':'移除引用 '+file.name,'aria-description':hint}));
          }
          return btn(h(Fragment,null,url?h('img',{alt:file.name,src:url}):h('span',{className:'cut'},file.name),'×'),remove,'bare',false,{title:'移除 '+file.name});
        }
        const jobRunStatusLabel={running:'运行中',stopping:'停止中',completed:'已完成',failed:'执行失败',killed:'已终止'};
        function formatJobDuration(ms){
          const total=Math.max(0,Math.floor(ms/1000));
          const hr=Math.floor(total/3600),min=Math.floor((total%3600)/60),sec=total%60;
          if(hr>0)return `${hr}小时${min}分`;
          if(min>0)return `${min}分${sec}秒`;
          return `${sec}秒`;
        }
        function formatJobBytes(n){
          const v=Number(n)||0;
          if(v<1024)return `${v} B`;
          if(v<1024*1024)return `${(v/1024).toFixed(1)} KB`;
          return `${(v/1024/1024).toFixed(2)} MB`;
        }
        function MemberJobItem({room:r,job,now,confirm,fail,compact}){
          const [openDetail,setOpenDetail]=state(false);
          const [loading,setLoading]=state(false);
          const [output,setOutput]=state(null);
          const [killing,setKilling]=state(false);
          const isLive=job.status==='running'||job.status==='stopping';
          async function loadOutput(){
            setLoading(true);
            try{
              const res=await rpc({action:'memberJobOutput',workspaceId:r.workspaceId,roomId:r.id,memberId:job.memberId,sessionId:job.sessionId,jobId:job.id});
              setOutput(res);
            }catch(e){fail?.(e.message)}finally{setLoading(false)}
          }
          effect(()=>{
            if(!openDetail)return;
            let activeFlag=true;
            const pull=async()=>{
              setLoading(true);
              try{
                const res=await rpc({action:'memberJobOutput',workspaceId:r.workspaceId,roomId:r.id,memberId:job.memberId,sessionId:job.sessionId,jobId:job.id});
                if(activeFlag)setOutput(res);
              }catch(e){if(activeFlag)fail?.(e.message)}finally{if(activeFlag)setLoading(false)}
            };
            pull();
            if(!isLive)return ()=>{activeFlag=false};
            const timer=setInterval(pull,2500);
            return ()=>{activeFlag=false;clearInterval(timer)};
          },[openDetail,job.id,isLive]);
          async function stopJob(){
            if(killing)return;
            if(!await confirm('停止成员后台任务？',`成员：${job.memberName}\n任务：${job.id}\n${job.label.slice(0,220)}`))return;
            setKilling(true);
            try{
              const res=await rpc({action:'memberJobKill',workspaceId:r.workspaceId,roomId:r.id,memberId:job.memberId,sessionId:job.sessionId,jobId:job.id});
              if(res?.room)publishRoom(r.workspaceId,r.id,res.room);
              if(openDetail)await loadOutput();
            }catch(e){fail?.(e.message)}finally{setKilling(false)}
          }
          const latest=output?.job||job;
          const timeText=isLive
            ?formatJobDuration(Math.max(0,(now||Date.now())-(job.startedAt||now||Date.now())))
            :(job.finishedAt?time(job.finishedAt):(jobRunStatusLabel[job.status]||job.status));
          return div('rrJobItem',
            h('button',{type:'button',className:'rrJobHead bare',onClick:()=>setOpenDetail(v=>!v),'aria-expanded':openDetail},
              avatar(job.memberName),
              h('span',{className:'rrJobDot '+job.status,title:jobRunStatusLabel[job.status]||job.status}),
              h('span',{className:'cut',style:{fontWeight:500,flex:'0 1 auto',maxWidth:compact?112:124}},job.memberName+(job.memberRemoved?'（已退出）':'')),
              h('span',{className:'cut grow',style:{color:'var(--dim)',fontSize:12},title:job.label},job.label),
              h('span',{className:'rrJobTime'},timeText),
              h('span',{className:'rrJobTime'},openDetail?'▴':'▾')),
            openDetail&&div('rrJobBody',
              div('rrJobMeta',
                h('span',{className:'badge'},jobRunStatusLabel[latest.status]||latest.status),
                h('span',null,job.id),
                h('span',null,'类型 '+job.kind),
                latest.exitCode!=null&&h('span',null,'退出码 '+latest.exitCode),
                h('span',null,'输出 '+formatJobBytes(latest.outputBytes??job.outputBytes))),
              div('rrJobCmd',job.label),
              latest.progress&&sub('进度：'+latest.progress),
              latest.detail&&sub('说明：'+latest.detail),
              h('pre',{className:'rrJobLog'},loading&&!output?'正在读取输出…':(output?.text?output.text:'暂无输出日志')),
              output?.truncated&&sub('仅展示最新尾部输出（只读模式，不干扰成员读取）'),
              row(
                btn(loading?'刷新中…':'刷新输出',loadOutput,'bare accent',loading),
                isDmId(job.sessionId)&&btn('查看私聊',()=>openMemberTools(job.sessionId),'bare'),
                grow(),
                isLive&&btn(killing?'停止中…':'停止任务',stopJob,'bare danger',killing))));
        }
        function MemberJobsDock({room:r,runningJobs,activeWatches,act,busy,open,confirm,fail}){
          const [expanded,setExpanded]=state(false);
          const [now,setNow]=state(()=>Date.now());
          const MAX_DOCK_JOBS=10,MAX_DOCK_WATCHES=10;
          effect(()=>{
            if(!runningJobs.length)return;
            const t=setInterval(()=>setNow(Date.now()),1000);
            return ()=>clearInterval(t);
          },[runningJobs.length>0]);
          const shownJobs=runningJobs.slice(0,MAX_DOCK_JOBS);
          const shownWatches=activeWatches.slice(0,MAX_DOCK_WATCHES);
          const totalCount=runningJobs.length+activeWatches.length;
          const headParts=[];
          if(runningJobs.length&&activeWatches.length)headParts.push(`后台运行中 · 进程 ${runningJobs.length} / 监听 ${activeWatches.length}`);
          else if(runningJobs.length)headParts.push(`成员后台任务运行中 · ${runningJobs.length} 项`);
          else headParts.push(`后台监听等待中 · ${activeWatches.length} 项 · 满足条件后自动继续`);
          if(runningJobs.length){
            const j=runningJobs[0];
            headParts.push(`${j.memberName}：${j.label.slice(0,26)}${j.label.length>26?'…':''} (${formatJobDuration(Math.max(0,now-(j.startedAt||now)))})`);
          }else if(activeWatches.length){
            const w=activeWatches[0];
            headParts.push(`${w.label}${w.progress?' · '+w.progress:''}`);
          }
          return div('rrJobsDock',
            div('rrJobsDockHead',
              runningJobs.length>0?h('span',{className:'rrJobDot running'}):icon('run',15),
              btn(h('span',{className:'cut',role:'status'},headParts.join(' · ')),()=>setExpanded(v=>!v),'grow bare accent rrJobsSummary',false,{title:'点击展开或收起后台进程与监听列表'}),
              activeWatches.length>0&&btn('立即检查',()=>act('jobWatchCheck',{},'已完成后台监听检查'),'bare accent',busy),
              btn(expanded?'收起':(totalCount>1?`展开 (${totalCount})`:'展开'),()=>setExpanded(v=>!v),'bare accent'),
              btn('全部详情',()=>open('run'),'bare')),
            expanded&&div('rrJobsDockBody',
              runningJobs.length>0&&div('rrJobsSection',
                div('rrJobsSectionHead',h('span',null,`运行中进程 · ${runningJobs.length}${runningJobs.length>MAX_DOCK_JOBS?`（最多展示 ${MAX_DOCK_JOBS} 条）`:''}`)),
                div('rrJobList',...shownJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail,compact:true}))),
                runningJobs.length>MAX_DOCK_JOBS&&row(sub(`还有 ${runningJobs.length-MAX_DOCK_JOBS} 条运行中进程未展开`),grow(),btn('在右侧查看全部',()=>open('run'),'bare accent'))),
              activeWatches.length>0&&div('rrJobsSection',
                div('rrJobsSectionHead',
                  h('span',null,`自动唤醒监听 · ${activeWatches.length}${activeWatches.length>MAX_DOCK_WATCHES?`（最多展示 ${MAX_DOCK_WATCHES} 条）`:''}`),
                  grow(),
                  btn('全部检查',()=>act('jobWatchCheck',{},'已完成后台监听检查'),'bare accent',busy),
                  btn('全部取消',()=>act('jobWatchCancel',{},'已取消全部后台监听'),'bare danger',busy)),
                div('rrJobList',...shownWatches.map(w=>h('div',{key:w.id,className:'rrWatchItem'},
                  row(h('strong',{className:'cut',style:{fontSize:12.5}},w.label),h('span',{className:'badge'},w.id),grow(),
                    btn('检查',()=>act('jobWatchCheck',{id:w.id},'已检查「'+w.label+'」'),'bare accent',busy),
                    btn('取消',()=>act('jobWatchCancel',{id:w.id},'已取消「'+w.label+'」'),'bare danger',busy)),
                  sub(`唤醒 @${w.wakeTargetName} · ${w.condition}${w.failureCondition?' · 异常：'+w.failureCondition:''}`),
                  sub(`${w.progress||'等待首次检测'}${w.deadline?' · 时限 '+time(w.deadline):''}`)))),
                activeWatches.length>MAX_DOCK_WATCHES&&row(sub(`还有 ${activeWatches.length-MAX_DOCK_WATCHES} 条监听未展开`),grow(),btn('在右侧查看全部',()=>open('run'),'bare accent')))));
        }
        // --- client/views-side.js ---
        function Side(p){
          const {ws,room:r,tab,view,open,person,members,busy,act,talk,source,confirm,live}=p;
          const memberButton=m=>btn([avatar(m.name),h('span',{className:'grow cut',key:'label'},m.name,h('span',{className:'sub cut'},m.model)),h('small',{key:'status'},m.removed?'已退出':r.live?.some(x=>x.id===m.id)?'思考中':m.muted?'已静音':m.participate===false?'仅@':'›')],()=>view('member',m),'nav',false,{key:m.id});
          switch(tab){
            case 'memory':return h(MemoryPanel,{...p,key:p.memorySource||0});
            case 'goal':return h(GoalPanel,{...p,key:r.goal?.revision||0});
            case 'add':return h(Member,{...p,key:'add'});
            case 'member':return person?h(Member,{...p,key:`${person.id}:${person.epoch}:${person.generation}:${person.removed}`}):h(GroupInfo,{...p,memberButton});
            case 'settings':return h(Settings,p);
            case 'tasks':return h(Tasks,p);
            case 'files':return h(Files,p);
            case 'search':return h(Search,p);
            case 'run':return h(Discussion,p);
            case 'versions':return h(Versions,p);
            default:return h(GroupInfo,{...p,memberButton});
          }
        }
        function GroupInfo({ws,room:r,view,open,members,busy,act,confirm,live,fail,memberButton,dissolve,removeMember}){
          const [query,setQuery]=state(''),[removing,remove]=state(false);
          const filter=m=>[m.name,m.handle,m.model].join(' ').toLowerCase().includes(query.trim().toLowerCase());
          const shown=members.filter(filter),past=r.members.filter(m=>m.removed&&filter(m));
          const line=(label,value,tab)=>btn(h(Fragment,null,h('span',null,label),h('small',{className:'cut'},value||'','  ›')),()=>open(tab),'settingRow');
          return div('gridWrap',input(query,setQuery,'搜索群成员',{type:'search',className:'memberSearch','aria-label':'搜索群成员'}),
            div('roster',...shown.map(m=>h('div',{key:m.id,className:'tile',title:modelLabel(m)},removing?btn('−',()=>{void removeMember(m)},'tileAdd danger',busy,{title:'移出 '+m.name}):face(r,m,fail,view),btn(m.name,()=>view('member',m),'caption',false,{title:m.name+' · 成员设置'}),h('small',{className:'cut',style:{maxWidth:'100%'}},m.model))),
              !query&&!r.archived&&div('tile',btn('＋',()=>view('add'),'tileAdd',busy,{'aria-label':'添加群成员'}),sub('添加')),
              (!query||removing)&&!r.archived&&div('tile',btn(removing?'✓':'−',()=>remove(!removing),'tileAdd',busy,{'aria-label':removing?'完成移出':'移出群成员'}),sub(removing?'完成':'移出'))),
              sub(query&&!shown.length?'未找到当前成员':removing?'点减号选择要移出的成员。':'点头像私聊 · 点昵称设置成员'),
              past.length>0&&h('details',{open:!!query||undefined},h('summary',null,'历史成员 · '+past.length),...past.map(memberButton)),
              div('groupBlock',line('群文件',r.files.length+' 项','files'),line('任务与成果',goalLabel(r)||states[r.run?.status]||'','tasks'),line('群记忆',(r.memory||[]).filter(x=>!x.retired).length+' 条','memory'),line('群设置','权限与偏好','settings')));
        }
        function Tasks({room:r,open,find}){
          const history=r.messages.filter(m=>m.channel==='public'&&m.author==='user'&&m.runId&&m.runId!==r.run?.id);
          const runs=new Map();
          for(const m of history)if(!runs.has(m.runId))runs.set(m.runId,m);
          const link=(label,value,tab)=>btn(h(Fragment,null,label,h('small',{className:'cut'},value+' ›')),()=>open(tab),'settingRow');
          return stack(r.goal&&sub(r.goal.objective),link('群聊目标',goalLabel(r)||'未设置','goal'),
            link('协作详情',states[r.run?.status]||'关注与等待','run'),link('方案记录',r.revisions.length+' 个版本','versions'),
            h('details',{className:'groupBlock'},h('summary',null,'历史交流 · '+runs.size),...[...runs.values()].reverse().map(m=>btn(h(Fragment,null,sub('#'+m.seq),h('span',{className:'cut grow'},m.text||'附件')),()=>find(m.seq),'nav',false,{key:m.seq}))));
        }
        function RoomActions({ws,room:r,act,busy,live,confirm,members,dissolve}){
          const activeWatches=(r.jobWatches||[]).filter(w=>w.status==='active').length;
          const topicLive=live||(r.live?.length>0)||activeWatches>0;
          const liveLabel=r.run?.status==='waiting'&&activeWatches>0?'后台任务等待中':(states[r.run?.status]||(activeWatches>0?'后台监听活跃':'进行中'));
          return stack(
              h('details',{className:'groupBlock',open:true},h('summary',null,'导出与归档'),sub(ws.title+' · .relay-room/'),row(btn('导出公开记录',async()=>{if(await confirm('导出公开记录？','公开消息将以明文 Markdown 保存至工作区，不包含单聊记录和附件正文。'))act('export')},'bare',busy),
              btn(r.archived?'解除归档':'归档群聊',async()=>{if(r.archived||await confirm('归档群聊？','保留群聊记录和资料，归档期间不能发言。'))act('settings',{patch:{archived:!r.archived}})},'bare',busy||live))),
              h('details',{className:'groupBlock'},h('summary',null,'危险操作'),
                topicLive&&sub(`当前有活动中的话题（${liveLabel}），点击解散后可选择先停止话题再解散。`),
                !r.dissolving&&members.some(m=>/-side2?$/.test(m.sessionId))&&btn('重建为普通会话并删除旧群',()=>dissolve(true),'bare danger',busy||r.archived),
                btn(r.dissolving?'继续解散群聊':'解散群聊',()=>dissolve(),'bare danger',busy)));
        }
        function KnowledgeList({room:r,act,confirm,busy,find}){
          const [query,search]=state(''),[offset,page]=state(0),[result,show]=state(null),[old,include]=state(false);
          effect(()=>{
            const cancel=new AbortController();
            const timer=setTimeout(()=>rpc({action:'knowledgeList',workspaceId:r.workspaceId,roomId:r.id,query,offset,includeOld:old},cancel.signal)
              .then(value=>{if(!cancel.signal.aborted)show(value)}).catch(e=>{if(!cancel.signal.aborted)show({error:e.message})}),180);
            return ()=>{clearTimeout(timer);cancel.abort()};
          },[r.id,r.rev,query,offset,old]);
          const labels={active:'有效',pending:'待核实',conflict:'有冲突',retired:'已停用',superseded:'已替代'};
          return stack(title('自动整理'),sub('从公开记录提取，按成员可见范围分别计算。复核影响该来源整条消息，不会修改原文。'),
            input(query,v=>{search(v);page(0)},'查找要求、决定、问题、验证…',{type:'search',maxLength:256}),
            check('包含已替代和停用的记录',old,v=>{include(v);page(0)}),
            result?.error&&sub(result.error),result?.items?.length===0&&sub('未找到相关记录'),
            ...(result?.items||[]).map((x,i)=>h('div',{key:x.seq+':'+i,className:'slab'},
              row(title(x.kind),sub(labels[x.status]||x.status),grow(),btn('#'+x.seq+' '+x.source.name,()=>find(x.seq),'bare accent')),
              x.text,sub(({human_confirmed:'本人确认',human_stated:'本人提出',member_report:'成员自述',structured_record:'协作记录'})[x.confidence]||'未核实'),
              x.supersededBy&&btn('替代记录 #'+x.supersededBy,()=>find(x.supersededBy),'bare accent'),
              ...(x.conflictsWith||[]).map(n=>btn('冲突 #'+n,()=>find(n),'bare accent',false,{key:n})),
              row(...[['confirmed','确认'],['pending','待核实'],['retired','停用']].map(([status,label])=>btn(label,async()=>{
                if(await confirm(`${label}来源 #${x.seq} 的自动记录？`,x.text))await act('reviewKnowledge',{seq:x.seq,status});
              },'bare',busy||r.archived,{key:status}))))),
            row(offset>0&&btn('上一页',()=>page(Math.max(0,offset-15)),'bare'),result?.nextOffset!=null&&btn('下一页',()=>page(result.nextOffset),'bare')));
        }
        function MemoryPanel({room:r,act,confirm,busy,memorySource,find}){
          const [source,setSource]=state(memorySource||''),[kind,setKind]=state('决定');
          const [text,setText]=state(r.messages[memorySource-1]?.text?.slice(0,500)||'');
          const disabled=busy||r.archived,items=(r.memory||[]).slice().reverse();
          const entry=x=>h('div',{className:'slab',key:x.seq},row(title(x.kind),grow(),btn('来源 #'+x.source,()=>find(x.source),'bare accent')),x.text,!x.retired&&btn('停用',async()=>{if(await confirm('停止后续注入？','保留来源和记录，不能撤回已被成员接收的内容。'))act('forget',{seq:x.seq})},'bare danger',disabled));
          return stack(sub('从公开消息点「加入群记忆」。仅能查看来源和确认记录的成员可获取。最近 16 条随群聊提供，其余按需查询。'),
            field('来源消息编号',input(source,v=>{setSource(v);const m=r.messages[Number(v)-1];setText(m?.channel==='public'?m.text.slice(0,500):'')},'例如 18',{type:'number',min:1})),
            select(kind,['决定','偏好','已否决','待核对'].map(x=>[x,x]),setKind,'记忆类型'),
            area(text,setText,'请核对或改写为简短结论，最多 500 字',{maxLength:500,rows:4}),
            btn('确认记住',async()=>{if(await act('remember',{source:Number(source),kind,text},'已加入群记忆')){setText('');setSource('')}},'solid',disabled||!source||!text.trim()),
            ...items.filter(x=>!x.retired).map(entry),items.some(x=>x.retired)&&h('details',null,h('summary',null,'已停用'),...items.filter(x=>x.retired).map(entry)),h(KnowledgeList,{room:r,act,confirm,busy,find}));
        }
        function GoalPanel({room:r,act,confirm,busy,live,goalDraft,clearGoalDraft,find,name,ctl}){
          const g=r.goal,revision=g?.revision||0,closed=['completed','ended'].includes(g?.status);
          const base=closed?null:g;
          const initialDraft=()=>({objective:goalDraft||base?.objective||'',requirements:base?.requirements||'',criteria:base?.criteria||'',strategy:base?.strategy||'context',refs:base?.refs.join(', ')||'',files:base?.files||[],turns:base?.turns||16,minutes:base?.minutes||30});
          const [seed]=state(goalDraft),[editing,editGoal]=state(!g||!!goalDraft),[draft,setDraft]=state(initialDraft);
          const update=k=>v=>setDraft(d=>({...d,[k]:v})),disabled=busy||r.archived,locked=disabled||live;
          const limits=g=>`每次最多 ${g.turns} 次发言、${g.minutes} 分钟，仍受群设置限制`;
          async function save(){
            const refs=draft.refs.split(/[,，\s]+/).filter(Boolean).map(x=>Number(x.replace(/^#/,'')));
            if(await act('goalSave',{...draft,refs,revision,minutes:+draft.minutes,turns:+draft.turns},'目标已保存，未启动模型')){if(seed&&goalDraft===seed)clearGoalDraft?.();editGoal(false)}
          }
          async function transition(status){
            if(['completed','ended'].includes(status)&&!await confirm(status==='completed'?'确认目标已完成？':'结束目标？','保留历史记录，后续不再注入此目标。'))return;
            await act('goalState',{revision,status});
          }
          const history=h('details',null,h('summary',null,'历史版本 · '+(r.goalHistory?.length||0)),...(r.goalHistory||[]).slice().reverse().map(x=>h('div',{key:x.revision,className:'slab'},title('V'+x.revision+' · '+time(x.at)),x.objective,sub(x.requirements),sub(x.criteria),sub('记录 '+x.reports.length+' 条'),btn('恢复为新版',async()=>{if(await confirm('重新共享旧版目标？','目标正文重新向全群公开，引用仍按历史权限过滤。不会启动模型。'))await act('goalSave',{revision,restore:x.revision})},'bare',locked))));
          if(editing)return stack(title(g?'修改目标 · 保留原版':'设置共享目标'),sub('目标正文、要求和完成条件将向全群共享。保存不调用模型，也不更改个人目标。'),
            field('长期目标',area(draft.objective,update('objective'),'希望大家长期围绕什么工作？',{rows:5,maxLength:6000})),
            field('必要要求与禁止事项',area(draft.requirements,update('requirements'),'可选',{maxLength:3000})),field('完成条件',area(draft.criteria,update('criteria'),'如何核对成果？',{maxLength:2000})),
            field('推进方式',select(draft.strategy,strategies,update('strategy'),'推进方式')),sub(draft.strategy==='context'?'只提供背景，普通聊天照常进行。':draft.strategy==='auto'?'明确启动后，有新进展时可继续核对，最终由你确认。':'随当前讨论核对目标，不自动开启下一次讨论。'),
            h('details',null,h('summary',null,'关联群消息与文件 · 按历史权限提供'),field('消息编号',input(draft.refs,update('refs'),'例如 12, 18, 23')),...r.files.map(f=>h('div',{key:f.id},check(f.name,draft.files.includes(f.id),()=>update('files')(toggle(draft.files,f.id)))))),
            draft.strategy!=='context'&&h('details',null,h('summary',null,'单次推进上限'),...[['turns','发言次数',120],['minutes','分钟',240]].map(([k,label,max])=>h('div',{key:k},field(label,input(draft[k],update(k),'',{type:'number',min:1,max}))))),
            live&&sub('请先结束当前讨论再保存。'),row(g&&btn('取消',()=>{setDraft(initialDraft());editGoal(false)},'bare'),btn('保存共享目标',save,'solid',locked||!draft.objective.trim())),history);
          return stack(row(title(`V${revision} · ${goalLabel(r)}`),grow(),btn(closed?'新建目标':'编辑',()=>editGoal(true),'bare',locked)),
            h('div',{className:'slab',style:{whiteSpace:'pre-wrap'}},g.objective),g.requirements&&field('必要要求',div('sub',g.requirements)),g.criteria&&field('完成条件',div('sub',g.criteria)),
            sub(strategies.find(x=>x[0]===g.strategy)?.[1]),row(...g.refs.map(seq=>btn('#'+seq,()=>find(seq),'bare accent',false,{key:seq}))),...r.files.filter(f=>g.files.includes(f.id)).map(f=>btn(f.name,()=>find(f.seq),'bare',false,{key:f.id})),
            !closed&&row(g.strategy!=='context'&&g.status==='active'&&btn('开始推进',async()=>{if(await confirm('召集所有共享目标的非静音成员？',limits(g)+'。将调用模型并可按目标执行实际工作，原生审批仍生效。'))await act('goalStart',{revision,confirmed:true})},'solid',locked),
              live&&r.run.goalRevision===revision&&r.run.status==='paused'?btn('继续讨论',()=>ctl('resume'),'',disabled):btn(g.status==='active'?'暂停推进':'恢复共享',()=>transition(g.status==='active'?'paused':'active'),'',disabled||live&&r.run.goalRevision!==revision),
              live&&r.run.goalRevision===revision&&btn('停止讨论',()=>ctl('stop'),'bare danger',disabled),btn('确认完成',()=>transition('completed'),'bare',locked),btn('结束目标',()=>transition('ended'),'bare danger',locked)),
            g.strategy!=='context'&&sub(limits(g)),sub(`本版目标专项推进 · 累计 ${g.usage?.turns||0} 次发言`),g.lastRun?.reason&&sub(g.lastRun.reason),
            h('details',null,h('summary',null,'本版目标期间的交接记录'),sub('含普通讨论，不代表目标验收。'),...r.invites.filter(i=>i.goalRevision===revision&&i.work).reverse().map(i=>h('div',{key:i.id,className:'slab'},sub(`${name(i.from)} → ${name(i.to)} · ${i.stale?'原版本需重新核对':workLabels[i.work]}`),i.question,row(...[i.seq,i.resultSeq,i.reviewSeq].filter(Boolean).map(seq=>btn('#'+seq,()=>find(seq),'bare accent',false,{key:seq})))))),
            title('成员报告 · 不代表验收'),!g.reports.length&&sub('暂无成员进展报告。'),...g.reports.slice().reverse().map((x,i)=>h('div',{key:x.seq+':'+i,className:'slab'},row(sub(`${name(x.by)} · ${x.type==='goal_ready'?'提议完成':x.type==='goal_blocked'?'需要人类决定':'进展报告'}`),grow(),btn('#'+x.seq,()=>find(x.seq),'bare accent')),x.text)),history);
        }
        function SessionHistory({room:r,member:old,rows,error,refresh,openItem}){
          const list=rows||[],has=list.length>0;
          if(!has&&!error&&rows!==null&&old.generation<=1&&!old.removed)return null;
          return h('details',{className:'groupBlock',open:Boolean(old.removed||error||has)},
            h('summary',null,`历史会话${rows?` · ${list.length}`:''}`),
            stack(
              sub(old.removed?'已移出成员的私聊会话保留在此，可直接打开或重新入群后恢复。':'重置成员后保留的旧会话可随时查看，但不再参与本群自动同步。'),
              error&&div('danger',error),
              rows===null&&!error&&sub('正在读取历史会话…'),
              ...list.map(item=>h('div',{key:item.id,className:'slab'},
                row(h('strong',null,`第 ${item.generation} 代${item.current?'（最近）':''}`),sub(item.model||''),grow(),
                  item.status==='available'||item.status==='archived'
                    ?btn(item.status==='archived'?'解除归档并打开':'打开私聊',()=>openItem(item),'bare accent')
                    :sub(item.status==='other_workspace'?'其他工作区':item.status==='missing'?'已删除':'不可打开')),
                sub([item.title,item.at&&time(item.at),item.status==='archived'?'已归档':item.released?'已转为工作区普通会话':''].filter(Boolean).join(' · ')))),
              rows&&!list.length&&!error&&sub('暂无可打开的历史会话。'),
              btn('刷新列表',refresh,'bare')));
        }
        function MemberModel({person,models,disabled,act,running}){
          const [pending,setPending]=state(false);
          const current=models.find(x=>x.provider===person.provider&&x.model===person.model);
          const choices=models.map((x,i)=>[String(i),`${x.model} · ${x.provider}`]);
          if(!current)choices.unshift(['',`${modelLabel(person)}（不可用）`]);
          const change=async(route,effort)=>{
            if(!route||disabled||pending||(route===current&&effort===(person.effort||'')))return;
            setPending(true);
            try{
              await act('selectMemberModel',{id:person.id,sessionId:person.sessionId,generation:person.generation,modelEpoch:person.modelEpoch||0,provider:route.provider,model:route.model,effort},'已同步到成员会话');
            }finally{setPending(false)}
          };
          const efforts=current?.efforts||[];
          return div('slab',title('会话模型'),
            h('fieldset',{disabled:disabled||pending||!models.length,style:{border:0,padding:0,margin:0,minWidth:0}},
              select(current?String(models.indexOf(current)):'',choices,i=>i!==''&&change(models[+i],''),'成员会话模型'),
              efforts.length>0&&field('推理强度',select(person.effort||'',[['','默认强度'],...efforts.map(e=>[e,e])],e=>change(current,e),'成员推理强度'))),
            sub(pending?'正在同步到成员会话…':!models.length?'暂未获取可用模型，请刷新群管理。':running?'选择后立即同步，下一次模型请求生效，不中断当前回答。':'选择后立即同步到私聊，无需保存设置。'));
        }
        function Member(p){
          const {room:r,person,models,busy,act,open,view,live,confirm,talk,source,tab,name}=p;
          const old=tab==='member'?person:null,adding=!old||old.removed;
          const [edits,updateEdits]=state({});
          const [addMode,setAddMode]=state('fresh'),[branch,setBranch]=state(null);
          const [shareGoal,share]=state(true),[shareGoalHistory,shareHistory]=state(false);
          const [historyRows,setHistoryRows]=state(null),[historyError,setHistoryError]=state(''),[historyReload,setHistoryReload]=state(0);
          const base=old?pickMember(old):makeMember(models,memberName(r.members),source?.model);
          const m={...base,...edits};
          const set=next=>updateEdits(Object.fromEntries(Object.entries(next).filter(([k,v])=>v!==base[k])));
          const [history,scope]=state('none'),[ranges,range]=state(''),[count,amount]=state(20),[summary,summarize]=state(''),[reuse,keep]=state(false);
          const disabled=busy||r.archived;
          const bound=old&&(!adding||reuse)&&(!old.fresh||old.legacyThrough);
          const importing=adding&&!old&&addMode==='branch';
          const myWatches=old?(r.watches||[]).filter(w=>w.memberId===old.id&&w.status==='active'):[];
          const myWaits=old?(r.waits||[]).filter(w=>w.memberId===old.id&&w.status==='waiting'):[];
          effect(()=>{
            if(!old)return;
            let closed=false;setHistoryError('');setHistoryRows(null);
            rpc({action:'pastSessions',workspaceId:r.workspaceId,roomId:r.id,id:old.id}).then(items=>{if(!closed)setHistoryRows(items)},e=>{if(!closed)setHistoryError(e.message)});
            return ()=>{closed=true};
          },[r.id,old?.id,old?.generation,old?.removed,historyReload]);
          async function openSavedSession(item){
            if(!old||!item)return;
            const ticket=++navigation,start=mount.getSnapshot();
            setHistoryError('');
            try{
              if(item.status==='archived'){
                if(!await confirm('解除归档并进入私聊？','该历史成员的私聊会话目前处于归档状态，解除归档后将显示在工作区并打开。'))return;
                await ctx.workspaces.unarchiveSession?.(item.id);
              }
              await ctx.sessions.refresh();
              const latest=await rpc({action:'pastSessions',workspaceId:r.workspaceId,roomId:r.id,id:old.id});
              setHistoryRows(latest);
              const current=latest.find(x=>x.id===item.id);
              if(!current||current.status!=='available')throw Error('历史会话已变化或未关联到当前工作区，请刷新列表');
              if(ticket===navigation&&start===mount.getSnapshot())await ctx.uiWorkspace.openSession(item.id);
            }catch(e){setHistoryError(e.message);p.fail?.(e.message)}
          }
          const primarySession=old&&old.removed?((historyRows||[]).find(x=>x.status==='available')||(historyRows||[]).find(x=>x.status==='archived')||null):null;
          function chooseBranch(item){
            setBranch(item);
            const next={...m,name:cleanNick(r.members,item.title||item.model?.model)};
            if(item.model){next.provider=item.model.provider;next.model=item.model.model;next.effort=item.model.effort||''}
            set(next);
          }
          const liveEditableKeys=['name','participate','canWatch','autoReply','canInvite','allowInvites','canDirect','allowDelegation','toolPolicy',...memberRights.map(([k])=>k)];
          async function save(){
            const member=adding?(bound?{...pickRights(m),name:m.name.trim(),hint:m.hint||'',participate:m.participate,canWatch:m.canWatch,autoReply:m.autoReply,canInvite:m.canInvite,allowInvites:m.allowInvites,canDirect:m.canDirect,allowDelegation:m.allowDelegation,toolPolicy:m.toolPolicy}:pickMember(m)):
              Object.fromEntries(Object.entries(pickMember(m)).filter(([k])=>k in edits&&(!bound||k==='name'||k==='hint'||liveEditableKeys.includes(k))));
            const value=adding?await act('add',{member,restoreId:old?.id,reuse,history,ranges,count:+count,summary,shareGoal,shareGoalHistory,...(importing&&branch?{sourceSessionId:branch.sessionId}:{})},importing?'已导入对话分支作为群成员':''):await act('member',{id:old.id,patch:member},'已保存成员设置');
            if(value)open('members');
          }
          const rights=field('授权公开消息编号',input(ranges,range,'例如 20-38,42'));
          const needsIdleForEdits=Object.keys(edits).some(k=>!liveEditableKeys.includes(k));
          return stack(old&&div('line',avatar(old.name),title('@'+old.handle),sub(old.removed?'已退出':old.muted?'已静音':old.participate===false?'仅被 @ 参与':'在群中')),
            old&&old.removed&&div('slab',
              title('历史成员管理'),
              row(
                btn(primarySession?.status==='archived'?'解除归档并进入私聊':'进入私聊',()=>openSavedSession(primarySession),'solid',busy||!primarySession),
                btn('删除用户',async()=>{if(await p.deleteMember(old))open('members')},'bare danger',disabled)),
              historyRows===null&&!historyError&&sub('正在查找该成员的私聊会话…'),
              historyRows!==null&&!primarySession&&sub('暂无可打开的私聊会话（移出前未建立私聊或私聊会话已删除）。'),
              primarySession&&sub(primarySession.released?'该私聊已转为工作区普通对话，点击可直接进入。':primarySession.status==='archived'?'该私聊已绑定工作区并归档，点击可解除归档并进入。':'点击可直接打开该历史成员的私聊会话。')),
            !adding&&h(Fragment,null,
               row(sub(`当前会话 · 第 ${old.generation} 代${old.fresh?' · 尚未启用':''}`),btn('打开当前会话',()=>privateChat(r,old,p.fail),'bare accent',disabled)),
               div('slab',title('会话与上下文'),
                 old.importedFrom?.sessionId&&sub(`分支来源：${old.importedFrom.title||old.importedFrom.sessionId}${old.importedFrom.workspaceTitle?' · '+old.importedFrom.workspaceTitle:''}`),
                 sub(`加入边界 #${old.joined} · 扫描至 #${old.cursor}`),sub('加入前历史授权：'+(old.grants.map(a=>a.join('–')).join(', ')||'无')),sub(`输入 ${old.usage?.inputTokens||0} · 输出 ${old.usage?.outputTokens||0} Token`))),
            !adding&&(myWatches.length>0||myWaits.length>0)&&div('slab',title('当前关注与等待'),
              ...myWatches.map(w=>h('div',{key:w.id,className:'row'},sub(`关注：${watchKinds[w.kind]||w.kind}${w.target?' · '+name(w.target):''}${w.label?' · '+w.label:''}`),grow(),btn('取消',()=>act('cancelWatch',{id:w.id}),'bare danger',disabled))),
              ...myWaits.map(w=>h('div',{key:w.id,className:'row'},sub(`等待 ${name(w.target)}：${w.label}`),grow(),btn('取消',()=>act('cancelWait',{id:w.id}),'bare danger',disabled)))),
            old&&h(SessionHistory,{room:r,member:old,rows:historyRows,error:historyError,refresh:()=>setHistoryReload(n=>n+1),openItem:openSavedSession}),
            adding&&!old&&choices({fresh:'新建空白成员',branch:'导入普通对话分支'},addMode,next=>{setAddMode(next);if(next==='fresh')setBranch(null)}),
            importing&&h(BranchPicker,{workspaceId:r.workspaceId,models,selectedId:branch?.sessionId||'',onPick:chooseBranch}),
            importing&&branch&&div('hint',`已选分支：${branch.title}${branch.workspaceTitle?' · '+branch.workspaceTitle:''}（原对话不受影响，也不会自动公开给其他群成员）`),
            adding&&r.goal&&check('共享当前目标正文（后续新版全群共享）',shareGoal,share),
            adding&&shareGoal&&r.goalHistory?.length>0&&check('允许查询历史范围内的旧版目标',shareGoalHistory,shareHistory),
            adding&&old&&!old.sessionReleased&&check('恢复原有会话',reuse,keep),reuse&&div('hint','原会话可能保留旧记忆。更改历史范围无法撤回已经接收的内容。'),
            bound&&(adding?div('slab',title('会话模型'),sub(modelLabel(old))):h(MemberModel,{key:old.sessionId,person:old,models,disabled,act,running:r.live?.some(x=>x.id===old.id)})),
            !old&&!importing&&source?.model&&sub('已填入来源会话的模型配置，不继承历史。'),editor(models,m,set,bound,p.presets,importing),sub('昵称仅限文字、数字、短横线和下划线，最多 32 字。'),
            h('details',{className:'groupBlock'},h('summary',null,'参与与协作权限'),stack(
              field('成员工具权限上限',select(m.toolPolicy||'project',Object.entries(levels),toolPolicy=>set({...m,toolPolicy}),'成员工具权限上限',controlHints.toolPolicy),controlHints.toolPolicy),
              div('permissionSwitches',
                check('接收未 @ 全员消息',m.participate!==false,participate=>set({...m,participate}),controlHints.participate),
                check('允许关注后续进展',m.canWatch!==false,canWatch=>set({...m,canWatch}),controlHints.canWatch),
                check('允许自动回应事件',m.autoReply!==false,autoReply=>set({...m,autoReply}),controlHints.autoReply),
                check('允许接受委派',m.allowDelegation!==false,allowDelegation=>set({...m,allowDelegation}),controlHints.allowDelegation),
                ...memberRights.map(([key,label])=>check(label,m[key]!==false,v=>set({...m,[key]:v}),controlHints[key])),
                check('可邀请成员',m.canInvite!==false,canInvite=>set({...m,canInvite}),controlHints.canInvite),
                check('可被成员邀请',m.allowInvites!==false,allowInvites=>set({...m,allowInvites}),controlHints.allowInvites),
                check('可委派任务',m.canDirect!==false,canDirect=>set({...m,canDirect}),controlHints.canDirect)))),
            adding&&h(Fragment,null,field('历史范围',select(history,[['none','仅加入后'],['recent','最近消息'],['selected','指定消息及附件'],['summary','仅以下摘要'],['all','全部公开历史']],scope,'加入前历史')),
              history==='selected'&&rights,history==='summary'&&area(summary,summarize,'输入允许成员查看的背景'),history==='recent'&&input(count,amount,'条数',{type:'number',min:1,max:10000}),sub('群公告与当前讨论对象对所有有效成员可见。')),
            btn(adding?old?'重新加入':importing?'导入分支成员':'添加成员':'保存设置',save,'solid',disabled||!m.name.trim()||(!adding&&live&&needsIdleForEdits)||!m.model||(importing&&!branch)),
            !adding&&h(Fragment,null,h('details',{className:'groupBlock'},h('summary',null,'高级设置与故障恢复'),stack(
              sub('仅在会话异常或需要全新上下文时使用。不是刷新或重新连接。'),
              btn('重置成员会话（保留群聊记录）',async()=>{
                if(await confirm(`重置 ${old.name} 的第 ${old.generation} 代会话？`,`保留群聊记录和已保存的旧会话，可从「历史会话」打开。新会话沿用 ${modelLabel(old)}，仅按授权获取群资料，不继承旧私聊记忆。相关等待和未处理邀请会取消。`))
                  await act('member',{id:old.id,patch:{reset:true,provider:old.provider,model:old.model,effort:old.effort||''}},'已重置，旧对话可在历史会话中查看');
              },'bare danger',disabled||live||Object.keys(edits).length>0),Object.keys(edits).length>0&&sub('请先保存成员设置。'))),
              btn('移出群聊',async()=>{if(await p.removeMember(old))open('members')},'bare danger',disabled)));
        }
        function Settings(p){
          const {ws,room:r,members,act,busy,open,view,confirm,live,fail,dissolve}=p;
          const [values,set]=state({}),[section,selectSection]=state('profile');
          const [ranges,setRanges]=state({});const val=n=>values[n]??(n==='name'?r.name:r.settings[n]);const update=n=>v=>set({...values,[n]:v});
          const num=(n,title,min,max)=>field(title,input(val(n),v=>update(n)(v===''?'':+v),'',{type:'number',min,max}));
          const recent=val('recent'),tokens=val('syncTokens'),mode=val('syncMode')??'delta',reserve=val('reserve')??8192,autoLimit=val('autoLimit')??50;
          const limits=r.syncLimits,contextDirty=['recent','syncTokens','syncMode','adaptive','reserve'].some(k=>k in values);
          const autoLimitError=!Number.isSafeInteger(autoLimit)||autoLimit<1||autoLimit>1000?'自动唤醒保护上限请填 1 至 1000 的整数':'';
          const contextError=!limits?(contextDirty?'后台尚未加载新版同步规则，请完整重启 DSH 后再保存。':''):
            !Number.isSafeInteger(recent)||recent<1||recent>limits.recent?`近期历史请填 1 至 ${limits.recent} 的整数`:
            !Number.isSafeInteger(tokens)||tokens<limits.min||tokens>limits.max?`历史预算请填 ${limits.min} 至 ${limits.max} 的整数`:
            !Number.isSafeInteger(reserve)||reserve<1024||reserve>128000?'预留空间请填 1024 至 128000 的整数':'';
          const preset=(label,n,t)=>btn(label,()=>{fail('');set({...values,recent:n,syncTokens:t})},recent===n&&tokens===t?'sel':'',!limits||busy||r.archived,{title:`${n} 条 · ${t.toLocaleString()} Token`});
          const patchMember=(m,patch)=>act('member',{id:m.id,patch});
          async function togglePermission(m,key,label){
            if(busy||r.archived)return;
            const current=key==='muted'?!!m.muted:m[key]!==false;
            const next=!current;
            await patchMember(m,{[key]:next});
          }
          async function grant(m){
            const text=(ranges[m.id]||'').trim();if(!text)return;
            if(await confirm(`向 ${m.name} 追加历史授权？`,'只允许访问所选公开消息及其可见资料。已经被模型读过的信息无法撤回。')&&await act('grant',{id:m.id,ranges:text},'已追加历史授权'))setRanges({...ranges,[m.id]:''});
          }
          const permissionCard=m=>h('article',{key:m.id,className:'permissionCard'},
            row(avatar(m.name),div('grow',h('strong',null,m.name),sub(modelLabel(m)),m.muted&&sub('已静音')),btn('详情',()=>view('member',m),'bare',busy)),
            field('工具上限',select(m.toolPolicy||'project',Object.entries(levels),toolPolicy=>patchMember(m,{toolPolicy}),'成员工具上限',controlHints.toolPolicy),controlHints.toolPolicy),
            div('permissionSwitches',
              check('参与全员消息',m.participate!==false,()=>togglePermission(m,'participate','参与全员消息'),controlHints.participate),
              check('允许关注进展',m.canWatch!==false,()=>togglePermission(m,'canWatch','允许关注进展'),controlHints.canWatch),
              check('允许自动回应',m.autoReply!==false,()=>togglePermission(m,'autoReply','允许自动回应'),controlHints.autoReply),
              check('接受委派任务',m.allowDelegation!==false,()=>togglePermission(m,'allowDelegation','接受委派任务'),controlHints.allowDelegation),
              check('可邀请成员',m.canInvite!==false,()=>togglePermission(m,'canInvite','可邀请成员'),controlHints.canInvite),
              check('可被成员邀请',m.allowInvites!==false,()=>togglePermission(m,'allowInvites','可被成员邀请'),controlHints.allowInvites),
              check('可委派任务',m.canDirect!==false,()=>togglePermission(m,'canDirect','可委派任务'),controlHints.canDirect),
              check('静音',!!m.muted,()=>togglePermission(m,'muted','静音'),controlHints.muted)),
            sub(r.settings.allowMemberManage===false?'群管理 · 总开关已关闭，以下设置暂不生效':'群管理 · 独立于项目读写权限'),
            div('permissionSwitches',...memberRights.map(([key,label])=>check(label,m[key]!==false,()=>togglePermission(m,key,label),controlHints[key]))),
            h('details',null,h('summary',null,`历史访问 · 加入后 #${m.joined}${m.grants.length?' · 有额外授权':''}`),stack(
              sub('加入前额外授权：'+(m.grants.map(a=>a.join('–')).join(', ')||'无')),field('公开消息编号',input(ranges[m.id]||'',text=>setRanges({...ranges,[m.id]:text}),'例如 #20-38,42')),
              btn('确认授权给 '+m.name,()=>grant(m),'bare accent',busy||r.archived||live||!(ranges[m.id]||'').trim()),
              sub('撤销访问不能让已读过的模型忘记内容。'))));
          const pages={
            profile:['基本资料',stack(
              field('群名称',input(val('name'),update('name'))),
              field('群公告',area(val('notice'),update('notice'))),
              field('群描述',area(val('description'),update('description'))),
              field('当前讨论主题 · 全群可见',area(val('subject'),update('subject'))))],
            collab:['协作与自主',stack(
              field('群消息默认工具范围',select(val('defaultPolicy')??'project',Object.entries(levels),update('defaultPolicy'),'群消息默认工具范围',controlHints.defaultPolicy),controlHints.defaultPolicy),
              sub('成员单次实际权限取群默认、本条上限与成员个人上限三者中最严格的一项。'),
              field('成员互邀策略',select(val('auto')??'confirm',[['auto','权限允许时自动'],['confirm','每次由我确认'],['manual','仅限人类召集']],update('auto'),'成员互邀策略',controlHints.auto),controlHints.auto),
              check('允许成员关注后续事件（watch）',val('allowWatch')!==false,update('allowWatch'),controlHints.allowWatch),
              check('允许成员间委派任务（delegate）',val('allowDelegate')!==false,update('allowDelegate'),controlHints.allowDelegate),
              check('允许成员提交成果与复查（outcome / review）',val('allowReview')!==false,update('allowReview'),controlHints.allowReview),
              check('群管理总开关 · 具体能力在成员权限中设置',val('allowMemberManage')!==false,update('allowMemberManage'),controlHints.allowMemberManage),
              num('autoLimit','自动唤醒保护上限（1–1000，默认 50）',1,1000),
              sub('成员无实质新信息时应自行静默；此上限仅作防失控保护，达到后暂停并可随时继续或调整。'),
              autoLimitError&&h('div',{className:'danger',role:'alert'},autoLimitError),
              check('允许离开页面后继续讨论',val('background')!==false,update('background'),controlHints.background),
              sub(`当前状态：${states[r.run?.status]||'空闲'}`))],
            permissions:['成员权限',stack(
              sub('不写 @ 时送达所有未静音且开启「参与全员消息」的成员；点名 @ 则直达指定成员。'),
              !r.archived&&row(btn('＋ 添加 / 导入分支成员',()=>view('add'),'bare accent',busy)),
              members.map(permissionCard),members.length===0&&sub('没有有效成员。'))],
            context:['上下文同步',stack(
              !limits&&div('hint','当前后台未报告新版预算范围。请在讨论结束后完整退出并重启 DSH。'),
              field('历史同步方式',select(mode,[['delta','智能增量 · 推荐'],['recent','最近消息'],['deep','深度回顾']],update('syncMode'),'历史同步方式',controlHints.syncMode),controlHints.syncMode),
              r.lookupEnabled&&stack(
                check('自动关联远期要求与相关历史',val('autoRecall')??true,update('autoRecall'),controlHints.autoRecall),
                check('附上长期记忆与待核实结论',val('autoKnowledge')??true,update('autoKnowledge'),controlHints.autoKnowledge),
                check('提供上次参与后的变化与待办简报',val('autoBriefing')??true,update('autoBriefing'),controlHints.autoBriefing),
                sub('本地整理，不额外调用模型。共享历史预算；关闭自动附加不影响有权查阅的原文。'),
                check('提供未同步消息索引',val('historyIndex')??true,update('historyIndex'),controlHints.historyIndex),
                check('讨论中提示其他成员的新回复',val('liveUpdates')??true,update('liveUpdates'),controlHints.liveUpdates),
                check('头像私聊可查已授权的群记录和文件',val('privateLookup')??true,update('privateLookup'),controlHints.privateLookup),
                sub('成员可按需查阅。独立作答期间隔离同批回答；关闭私聊查阅不会清除原生会话已有记忆。')),
              sub(({delta:'按成员跳过已送达的历史，优先固定消息和未读的人类要求。没放下的原文下次仍可补入。',recent:'每次重新提供最近的可见历史，固定消息另外优先。',deep:'从新到旧回顾可见历史，仅按预算筛选，不限制条数。'})[mode]),
              div('contextPresets',preset('精简',6,4000),preset('均衡',20,16000),preset('详细',60,48000),preset('长对话',120,100000)),
              sub(`${mode==='deep'?'不限条数':`常规历史 ${recent} 条`} · 每次约 ${tokens.toLocaleString()} Token 上限，不改变模型容量或聊天记录保存范围。`),
              check('按成员可用空间自动缩减预算',val('adaptive')??true,update('adaptive'),controlHints.adaptive),
              sub('按最近一次原生请求估算，另留工具与回答空间。取不到同模型用量时使用手动上限。'),
              limits&&h('details',null,h('summary',null,'高级设置 · 自定义条数和预算'),stack(
                mode!=='deep'&&num('recent',`常规历史 · 1–${limits.recent} 条`,1,limits.recent),
                num('syncTokens',`历史预算 · ${limits.min}–${limits.max} Token`,limits.min,limits.max),
                num('reserve','预留空间 · 1024–128000 Token',1024,128000))),
              contextError&&h('div',{className:'danger',role:'alert'},contextError),
              !contextError&&tokens>32000&&div('hint','长历史可能增加费用、延迟或超过部分模型的上下文窗口。请为原生历史和回答留出空间。'),
              h('details',null,h('summary',null,'各成员上次同步情况'),...members.map(m=>{const last=m.ledger?.at(-1),s=last?.stats;return h('div',{className:'slab',key:m.id},m.name+' · '+(last?`送达 ${last.delivered.length} 条（含请求）`:'暂无记录'),s&&sub(`历史约 ${s.used} / ${s.limit} Token · ${s.adaptive?'已按容量估算':'手动上限'}${s.recovering?' · 已回补背景':''}`),s&&sub(`去重 ${s.duplicates} · 未完整同步 ${s.skipped} · 附节选 ${s.excerpts}`))})) )],
            security:['安全与管理',stack(
              check('在工作区隐藏成员私聊',val('hidePrivateSessions')!==false,update('hidePrivateSessions'),controlHints.hidePrivateSessions),
              sub('默认隐藏。取消勾选并保存后，本群私聊会显示在工作区会话列表。隐藏不影响头像入口、记录或未读状态。'),
              h(RoomActions,p))]
          };
          const anyError=contextError||autoLimitError;
          return stack(div('permissionNav',...['profile','collab','permissions','context','security'].map(key=>btn(pages[key][0],()=>{fail('');selectSection(key)},section===key?'sel':'',false,{key}))),
            div('stack',pages[section][1]),
            section!=='context'&&contextError&&sub('上下文：'+contextError),
            section!=='collab'&&autoLimitError&&sub('协作：'+autoLimitError),
            Object.keys(values).length>0&&btn('保存所有更改',async()=>{if(values.background||values.auto==='auto')if(!await confirm('更新群组协作设置？','邀请与关注行为仍受各成员权限、历史可见性和宿主安全策略约束。'))return;if(await act('settings',{patch:values},'设置已保存'))set(current=>Object.fromEntries(Object.entries(current).filter(([k,v])=>v!==values[k])))},'solid',busy||r.archived||!!anyError));
        }
        function Search({room:r,list,find,pub}){
          const [q,set]=state(''),[author,filter]=state(''),[day,date]=state(''),[kind,type]=state(''),[limit,show]=state(50);
          const matches=list.filter(m=>{
            const d=new Date(m.at),files=r.files.filter(f=>m.fileIds?.includes(f.id));
            if(author&&author!==m.author||day&&new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)!==day)return false;
            if(![m.name,m.text,'#'+m.seq,...(m.tools||[]),...files.map(f=>f.name)].join(' ').toLowerCase().includes(q.toLowerCase()))return false;
            return !kind||({pin:r.pins.includes(m.seq),file:files.length,image:files.some(f=>/\.(png|webp|gif|jpe?g)$/i.test(f.name)),code:m.text.includes('```'),link:/https?:\/\//.test(m.text),tool:m.tools?.length,version:r.revisions.some(v=>v.seq===m.seq)})[kind];
          }).reverse();
          return stack(sub(pub?'仅搜索群内公开记录':'仅搜索当前单聊'),input(q,set,'关键词、#编号或文件名',{type:'search'}),
            select(author,[['','全部成员'],['user','你'],['system','系统'],...r.members.map(m=>[m.id,m.name+(m.removed?'（已退出）':'')])],filter,'发言人'),
            select(kind,[['','全部内容'],['pin','固定消息'],['file','文件'],['image','图片'],['code','代码'],['link','链接'],['tool','执行摘要'],['version','方案版本']],type,'内容类型'),input(day,date,'',{type:'date','aria-label':'日期'}),sub(`${matches.length} 条记录`),
            ...matches.slice(0,limit).map(m=>btn(stack(sub(`#${m.seq} · ${m.name} · ${time(m.at)}`),div('',m.text.slice(0,100))),()=>find(m.seq),'nav',false,{key:m.seq})),matches.length>limit&&btn('查看更多',()=>show(limit+50)));
        }
        function Files({room:r,files,attach,act,confirm,fail,busy,pub,find,live}){
          const [base,choose]=state(null),[diff,compare]=state(null);
          async function compareWith(f,offset=0){
            load(true);try{
              const result=await rpc({action:'compareFiles',roomId:r.id,workspaceId:r.workspaceId,beforeId:base.id,afterId:f.id,offset});
              compare({result,f});
            }catch(e){fail(e.message)}finally{load(false)}
          }
          const [q,set]=state(''),[path,bind]=state(''),[image,preview]=state(null),[reading,load]=state(false);
          const disabled=busy||r.archived||reading;
          async function upload(file,copy=false){
            if(!file)return;
            load(true);try{
              if(copy||documentCopy(file)){
                if(await confirm('公开分享文档副本？',file.name+' · 加密保存，含隐藏工作表及现有公式缓存。'))await act('shareReference',{document:await readImageFile(file,'document')},'已分享文档');
                return;
              }
              if(isImageFile(file)){
                if(await confirm('分享图片副本到群聊？',file.name+' · 图片将随群聊加密保存。'))await act('shareReference',{image:await readImageFile(file)},'已分享图片');
                return;
              }
              const [path]=await resolveFiles(r,[file]);
              if(await confirm('确认分享匹配到的工作区文件？',path+'\n'+referenceNotice))await act('shareReference',{path},'已分享文件位置');
            }catch(e){fail(e.message)}finally{load(false)}
          }
          async function download(f,display=false){
            const item=await act('download',{id:f.id});if(!item)return;
            if(display){const ext=f.name.split('.').at(-1).toLowerCase();return preview({id:f.id,src:`data:image/${ext==='jpg'?'jpeg':ext};base64,${item.base64}`})}
            const data=Uint8Array.from(atob(item.base64),s=>s.charCodeAt(0));
            const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}));link.download=item.name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
          }
          return stack(input(q,set,'查找文件名',{type:'search'}),pub&&div('slab',title('分享至群聊'),sub(referenceNotice),h('input',{type:'file','aria-label':'选择工作区文件',disabled,onChange:e=>{const f=e.target.files?.[0];e.target.value='';upload(f)}}),
            input(path,bind,'工作区相对路径，如 results/报告.pdf'),btn('分享文件位置',async()=>{if(await confirm('公开分享文件位置？',path+'\n'+referenceNotice)&&await act('shareReference',{path},'已分享文件位置'))bind('')},'',disabled||!path.trim()),
            field('加密文档副本 · PDF / XLSX / CSV / TXT / MD，最多 8 MiB',h('input',{type:'file',accept:'.pdf,.xlsx,.csv,.txt,.md',disabled,onChange:e=>{const f=e.target.files?.[0];e.target.value='';upload(f,true)}}))),
            base&&row(sub('对比基准：#'+base.seq+' '+base.name),btn('取消对比',()=>{choose(null);compare(null)},'bare')),
            diff&&div('slab',title('对比 #'+diff.f.seq+' · '+(diff.result.equal?'内容相同':'内容不同')),sub(`${diff.result.before.bytes} → ${diff.result.after.bytes} 字节`),
              diff.result.kind==='text'?h('pre',{style:{whiteSpace:'pre-wrap',maxHeight:300,overflow:'auto'}},(diff.result.approximate?'近似差异\n':'')+diff.result.lines.map(x=>({add:'+ ',del:'− ',context:'  '})[x.type]+x.text+(x.clipped?'…':'')).join('\n')):sub('二进制文件仅比较字节，不代表内容含义相同。'),
              diff.result.nextOffset!=null&&btn('继续查看',()=>compareWith(diff.f,diff.result.nextOffset),'bare',disabled)),
            ...r.files.filter(f=>f.name.toLowerCase().includes(q.toLowerCase())).reverse().map(f=>h('div',{className:'slab',key:f.id,onContextMenu:f.kind==='reference'?fileMenu(r.anchorId,()=>referencePath(r,f)):undefined},
              f.kind==='reference'?h(ReferenceCard,{room:r,file:f,panel:true}):h('strong',null,f.name),
              f.kind!=='reference'&&sub(`${f.kind==='image'?'图片副本':f.kind==='snapshot'?'文件快照':'旧附件'} · ${f.bytes.toLocaleString()} 字节`),
              pub&&row(f.kind==='reference'&&btn('保存当前版本',async()=>{if(await confirm('将当前文件保存为新的群文件？',f.path+' · 副本公开给当前群，原位置仍指向最新内容。'))await act('snapshotFile',{id:f.id})},'bare',disabled),
                !base?btn('选为对比基准',()=>choose(f),'bare',disabled):base.id!==f.id&&btn('与基准比较',()=>compareWith(f),'bare accent',disabled)),
              image?.id===f.id&&h('img',{src:image.src,alt:f.name}),row(pub&&btn(files.includes(f.id)?'移出草稿':'引用',()=>attach(toggle(files,f.id)),'',disabled),
                f.kind==='reference'?btn('打开文件位置',()=>revealReference(r,f).catch(e=>fail(e.message)),'bare',busy):btn('下载',()=>download(f),'bare',busy),
                f.kind!=='reference'&&/\.(png|webp|gif|jpe?g)$/i.test(f.name)&&btn('预览',()=>download(f,true),'bare',busy),pub&&btn(`定位消息 #${f.seq}`,()=>find(f.seq),'bare')))),!r.files.length&&sub('还没有共享文件。'));
        }
        function Discussion({room:r,live,pending,ctl,act,busy,members,name,find,confirm,fail}){
          const [selected,waiter]=state(''),[requested,who]=state(''),[label,desc]=state(''),[repeat,again]=state(false);
          const [nextLimit,setNextLimit]=state(()=>String(r.run?.autoLimit||r.settings.autoLimit||50));
          const [now,setNow]=state(()=>Date.now());
          const id=members.find(m=>m.id===selected)?.id||members[0]?.id||'';
          const others=members.filter(m=>m.id!==id);
          const target=others.find(m=>m.id===requested)?.id||others[0]?.id||'';
          const memberChoices=members.map(m=>[m.id,m.name]),q=r.run,disabled=busy||r.archived;
          const inboxEntries=Object.entries(r.inboxes||{}).filter(([,list])=>list?.length>0);
          const watches=(r.watches||[]).filter(w=>w.status==='active'),claims=(r.claims||[]).filter(c=>c.active);
          const jobWatches=r.jobWatches||[],activeJobs=jobWatches.filter(w=>w.status==='active'),pastJobs=jobWatches.filter(w=>w.status!=='active').slice(-8).reverse();
          const memberJobs=r.memberJobs||[],runningMemberJobs=memberJobs.filter(j=>j.status==='running'||j.status==='stopping'),settledMemberJobs=memberJobs.filter(j=>j.status!=='running'&&j.status!=='stopping');
          effect(()=>{
            if(!runningMemberJobs.length)return;
            const t=setInterval(()=>setNow(Date.now()),1000);
            return ()=>clearInterval(t);
          },[runningMemberJobs.length>0]);
          const jobStatusLabel={active:'监听中',triggered:'已唤醒',failed:'命中异常',expired:'已超时',cancelled:'已取消',invalid:'目标不可用'};
          const MAX_SIDE_LIVE=20,MAX_SIDE_SETTLED=12;
          const visibleLiveJobs=runningMemberJobs.slice(0,MAX_SIDE_LIVE);
          const visibleSettledJobs=settledMemberJobs.slice(0,MAX_SIDE_SETTLED);
          return stack(
            memberJobs.length>0&&div('slab',
              row(title(`成员后台任务 · ${runningMemberJobs.length>0?`运行中 ${runningMemberJobs.length} / 共 ${memberJobs.length}`:`共 ${memberJobs.length}`}`),grow(),sub('只读聚合各成员私聊任务')),
              visibleLiveJobs.length>0&&div('rrJobList',...visibleLiveJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail}))),
              runningMemberJobs.length>MAX_SIDE_LIVE&&sub(`运行中任务已达展示上限（最多 ${MAX_SIDE_LIVE} 条），其余 ${runningMemberJobs.length-MAX_SIDE_LIVE} 条请在对应成员私聊查看`),
              settledMemberJobs.length>0&&(runningMemberJobs.length>0
                ?h('details',null,h('summary',null,`已结束后台任务 · ${settledMemberJobs.length}${settledMemberJobs.length>MAX_SIDE_SETTLED?`（显示最近 ${MAX_SIDE_SETTLED} 条）`:''}`),h('div',{className:'rrJobList',style:{marginTop:8}},...visibleSettledJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail}))))
                :h('div',{className:'rrJobList'},...visibleSettledJobs.map(j=>h(MemberJobItem,{key:j.id,room:r,job:j,now,confirm,fail})),settledMemberJobs.length>MAX_SIDE_SETTLED&&sub(`仅展示最近 ${MAX_SIDE_SETTLED} 条已结束任务`)))),
            q?div('slab',title(describe(q)+' · '+(q.status==='waiting'&&activeJobs.length?'后台任务等待中':states[q.status])),
            sub(`已发言 ${q.used||0} 次 · 自动唤醒 ${q.autoUsed||0}/${q.autoLimit||r.settings.autoLimit||50} · ${channels[q.channel]||q.channel} · ${levels[q.access]||q.access}`),
            sub('参与者：'+(q.participants||[]).map(name).join('、')),
            q.reason&&sub(q.reason),
            inboxEntries.length>0&&sub('待唤醒收件箱：'+inboxEntries.map(([mid,list])=>`${name(mid)}(${list.length})`).join('、')),
            q.failures?.length>0&&stack(...q.failures.map(f=>row(sub(`${name(f.memberId)} · ${f.title}`),grow(),btn('定位处理',()=>find(f.seq),'bare accent')))),
            live&&row(input(nextLimit,setNextLimit,'自动唤醒上限',{type:'number',min:1,max:1000,style:{width:100}}),btn('调整保护上限',()=>ctl('adjustAutoLimit',{autoLimit:+nextLimit}),'bare accent',disabled||!(+nextLimit>=1&&+nextLimit<=1000))),
            ...(r.live||[]).map(x=>btn('中断 '+name(x.id),()=>ctl('interrupt',{id:x.id}),'bare danger',busy,{key:x.id}))):sub('当前没有运行中的讨论'),
            activeJobs.length>0&&div('slab',row(title(`后台任务监听 · ${activeJobs.length}`),grow(),btn('全部立即检查',()=>act('jobWatchCheck',{},'已完成后台监听检查'),'bare accent',disabled)),
              ...activeJobs.map(w=>h('div',{key:w.id,className:'stack',style:{gap:4,borderTop:'1px solid var(--line)',paddingTop:8}},
                row(h('strong',null,w.label),h('span',{className:'badge'},w.id),grow(),btn('立即检查',()=>act('jobWatchCheck',{id:w.id},'已检查「'+w.label+'」'),'bare accent',disabled),btn('取消',()=>act('jobWatchCancel',{id:w.id},'已取消「'+w.label+'」'),'bare danger',disabled)),
                sub(`条件：${w.condition}${w.failureCondition?' · 异常：'+w.failureCondition:''}`),
                sub(`唤醒：@${w.wakeTargetName} · ${w.progress||'等待首次检测'}${w.deadline?' · 时限 '+time(w.deadline):''}`)))),
            pastJobs.length>0&&h('details',{className:'slab'},h('summary',null,`历史后台监听 · ${pastJobs.length}`),
              ...pastJobs.map(w=>h('div',{key:w.id,className:'sub',style:{borderTop:'1px solid var(--line)',paddingTop:6}},`${w.label} (${w.id}) · ${jobStatusLabel[w.status]||w.status}${w.progress?' · '+w.progress:''}`))),
            ...pending.map(i=>h('div',{key:i.id,className:'slab'},title(name(i.from)+(i.action==='wait'?' 等待 ':' → ')+name(i.to)),i.question,row(btn('拒绝',()=>act('invite',{id:i.id,accept:false}),'',disabled),btn(i.action==='wait'?'允许等待':'允许回应',()=>act('invite',{id:i.id,accept:true}),'solid',disabled)))),
            watches.length>0&&div('slab',title(`事件关注 · ${watches.length}`),...watches.map(w=>h('div',{key:w.id,className:'row'},sub(`${name(w.memberId)} 关注「${watchKinds[w.kind]||w.kind}」${w.target?' · '+name(w.target):''}${w.label?' · '+w.label:''}${w.repeat?'（持续）':'（一次）'}`),grow(),btn('取消',()=>act('cancelWatch',{id:w.id}),'bare danger',disabled)))),
            claims.length>0&&div('slab',title(`操作认领 · ${claims.length}`),...claims.map(c=>h('div',{key:c.id||c.scope,className:'sub'},`${name(c.memberId)}：${c.scope}`))),
            ...r.invites.filter(i=>i.work&&i.runId===q?.id).reverse().map(i=>h('div',{key:i.id,className:'slab'},title(`${name(i.from)} → ${name(i.to)} · ${i.stale?'版本有变化，需复查':workLabels[i.work]}`),i.question,sub([`来源 #${i.seq}`,i.resultSeq&&`反馈 #${i.resultSeq}`,i.reviewSeq&&`复查 #${i.reviewSeq}`].filter(Boolean).join(' · ')),!live&&['assigned','submitted','unconfirmed'].includes(i.work)&&sub('本轮已结束，未验收'))),
            h('details',null,h('summary',null,'按成员统计 · Token'),...r.members.map(m=>h('div',{key:m.id,className:'sub'},`${m.name} · 输入 ${m.usage?.inputTokens||0} / 输出 ${m.usage?.outputTokens||0}`)),sub('仅计入原生返回的可用数据。')),
            memberChoices.length>0&&field('选择成员',select(id,memberChoices,waiter,'成员')),btn('请该成员总结公开讨论',()=>ctl('summary',{id}),'',disabled||!id||live),
            memberChoices.length>1&&div('slab',title('等待结果'),field(name(id)+' 等待谁提交？',select(target,others.map(m=>[m.id,m.name]),who,'提交成员')),input(label,desc,'结果名称，需与提交时完全匹配'),check('持续复查新提交',repeat,again),sub('存在匹配成果时可能立即唤醒等待者。'),btn('登记等待',async()=>{if(await act('wait',{id,target,label,repeat}))desc(current=>current===label?'':current)},'solid',disabled||!target||target===id||!label.trim())),
            ...(r.waits||[]).slice().reverse().map(w=>h('div',{key:w.id,className:'slab'},name(w.memberId)+' 等待 '+name(w.target),sub(w.label+' · '+(states[w.status]||w.status)),w.status==='waiting'&&btn('取消等待',()=>act('cancelWait',{id:w.id}),'bare danger',disabled))));
        }
        function Versions({room:r,busy,act,confirm,find,pub,fail}){
          return stack(sub('成员可在讨论中提交候选修订。采纳将更新共同参考版本，不会直接覆盖项目文件。'),
            !r.revisions.length&&title('暂无候选方案'),...r.revisions.slice().reverse().map(v=>h('div',{className:'slab',key:v.id},title(v.title),sub(`#${v.seq} · ${r.adopted===v.id?'当前版本':'候选版本'}`),v.base&&sub('基于 '+v.base),
              h('details',null,h('summary',null,'查看方案'),markdown(v.text)),row(pub&&btn('定位',()=>find(v.seq),'bare'),h(CopyAction,{text:v.text,fail}),r.adopted!==v.id&&btn('采纳',async()=>{if(await confirm('采纳此版本？',v.title))act('adopt',{id:v.id})},'solid',busy||r.archived)))));
        }
      }
    };
  }
});
