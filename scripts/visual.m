#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static void inspect(WKWebView *view, NSUInteger i, NSUInteger retry, BOOL waiting) {
    NSArray *pages = @[@"overview",@"diagnostics",@"efi",@"boot",@"kext",@"acpi",@"nvram",@"hardware",@"graphics",@"audio",@"network",@"usb",@"disks",@"sleep",@"backups",@"updates",@"tools",@"help",@"settings"];
    if (NSProcessInfo.processInfo.environment[@"EVY_VISUAL_LOG"]) {
        pages = [pages arrayByAddingObject:@"timeline"];
    }
    if (NSProcessInfo.processInfo.environment[@"EVY_VISUAL_SAMPLE"]) {
        pages = [pages arrayByAddingObject:@"opencore"];
    }
    if (i == pages.count || retry > 240) {
        NSLog(@"visual audit stopped at %lu", (unsigned long)i);
        return;
    }
    NSString *script = waiting
        ? @"(() => {const c=document.querySelector('.content'); return !!c && getComputedStyle(c).opacity==='1' && !document.querySelector('[role=status]') && document.fonts.status==='loaded'})()"
        : [NSString stringWithFormat:@"(() => {if(!document.querySelector('.refresh') || document.querySelector('[role=status]'))return false; document.querySelectorAll('nav button')[%lu].click();return true})()", (unsigned long)(i == 19 ? 3 : i)];
    if (waiting && i == 0) {
        // Wait for two real samples. Frame timing requires an unobscured view.
        script = @"(() => {"
        "const meters = [...document.querySelectorAll('.dial strong')];"
        "if(meters.length !== 4 || document.querySelector('[role=status]')) return false;"
        "if (!document.hidden && !window.frameAudit) {"
        "const samples = window.frameAudit = [];"
        "const observe = t => { samples.push(t); if(samples.length < 121) requestAnimationFrame(observe) };"
        "requestAnimationFrame(observe);"
        "}"
        "return (document.hidden || window.frameAudit?.length === 121) && [0,2,3].every(n => meters[n].textContent.includes('%'))"
        "})()";
    }
    if ([pages[i] isEqualToString:@"opencore"]) {
        script = waiting ? @"(() => {const tab=document.querySelectorAll('.page-1 .tabs button')[4]; if(!tab)return false;if(!tab.classList.contains('active')){tab.click();return false}return true})()" : @"(() => {document.querySelectorAll('nav button')[2].click();return true})()";
    } else if (waiting && i == 19) {
        script = @"(() => { if(document.querySelector('[role=status]'))return false; const open=document.querySelector('.page-2 .empty button.primary'); if(open){open.click();return false} return !!document.querySelector('.page-2 .timeline') })()";
    }
    if (waiting && i == 2 && NSProcessInfo.processInfo.environment[@"EVY_VISUAL_SAMPLE"]) {
        script = @"(() => { if(document.querySelector('[role=status]'))return false; const open=document.querySelector('.page-1 .empty button.primary'); if(open){open.click();return false} return !!document.querySelector('.page-1 .tabs') })()";
    }
    if (waiting && [pages[i] isEqualToString:@"hardware"]) {
        // The monitor starts its own CPU baseline after navigation.
        script = @"(() => document.querySelector('.page-4 .monitor h2')?.textContent.includes('%') && !document.querySelector('[role=status]'))()";
    }
    if (waiting && i == 11) {
        script = @"(() => { const c=document.querySelector('.page-6'); if(!c||document.querySelector('[role=status]'))return false; if(!c.dataset.scanned){c.dataset.scanned='1';c.querySelector('section .heading button').click();return false} return true })()";
    }
    if (waiting && NSProcessInfo.processInfo.environment[@"EVY_REDACT"]) {
        // Mask the live view before WebKit takes a snapshot. Review each image outside Git.
        NSString *privacy =
        @"(() => {if(!document.querySelector('.content'))return false;"
        "if(!document.getElementById('capture-style')){"
        "const style=document.createElement('style');style.id='capture-style';style.textContent=`"
        "html{background:#080808!important}"
        ":is(.meter-model,.specs b,.specs small:last-child,.quick .row>div,.rail .row>div,.event small,.event time,.footer span,"
        ".page-1:has(.tabs button:nth-child(5).active) .row>div,.page-1 .row>span,.page-1 .row>div,.page-4 .row>div,.page-4 section:first-of-type .row:first-child>span,"
        ".page-4 summary,.page-6 summary,.page-7 summary,.page-8 summary,.page-16 summary,.port-list .panel span,"
        ".feature-row div,.page-6 .row>div,.page-7 .row>div,.page-8 .row>div,.page-16 .row>div,"
        ".page-9 .heading>*,.page-9 .row>*,.page-9 .bar,.page-11 .row>*,.page-12 .row>span,"
        ".usb-grid small,.usb-grid b,.usb-grid span,.storage-path,.page-17 .row>div,.page-18 .row>div)"
        "{position:relative;visibility:hidden;min-width:56px}.meter-model{position:absolute!important}"
        "*:not(svg):not(path):not(rect):not(circle){text-shadow:none}"
        ".storage-path{display:inline-block}.capture-mask::after{content:'';display:block;position:absolute;visibility:visible;left:0;top:50%;"
        "transform:translateY(-50%);border-radius:5px;background:#929292;width:min(100%,116px);height:10px}"
        ".row>div.capture-mask::after{right:0;left:auto}"
        ".usb-grid input{color:transparent!important}"
        ".specs small:last-child,.event time,.event small,.footer span,.notice,.page-9 .bar i{visibility:hidden!important}"
        "`;document.head.appendChild(style)}"
        "for(const e of document.querySelectorAll('.content :is(b,span,summary,div,h2,small)')){"
        "if(getComputedStyle(e).visibility==='hidden'&&getComputedStyle(e.parentElement).visibility==='visible'&&e.offsetWidth&&e.offsetHeight)e.classList.add('capture-mask')}"
        "document.querySelector('.page-4 .monitor')?.closest('section')?.scrollIntoView({block:'start'});"
        "return document.getElementById('capture-style').sheet.cssRules.length>3})()";
        script = [NSString stringWithFormat:@"%@ && %@", privacy, script];
    }
    [view evaluateJavaScript:script completionHandler:^(id ready, NSError *err) {
        if (retry && retry % 20 == 0) {
            [view evaluateJavaScript:@"[document.visibilityState,!!document.querySelector('.refresh'),!!document.querySelector('[role=status]'),!!document.querySelector('.content'),document.fonts.status]" completionHandler:^(id state, NSError *failure) {
                if (!failure) NSLog(@"capture readiness %@, script error %ld", [state componentsJoinedByString:@","], (long)err.code);
            }];
        }
        if (err || ![ready boolValue] || !waiting) {
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (i == 0 && [ready boolValue] ? 5500 : (i == 7 ? 3200 : 700))*NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                inspect(view,i,retry+1,waiting || (!err && [ready boolValue]));
            });
            return;
        }
        if (i == 0) {
            [view evaluateJavaScript:@"document.hidden ? 0 : 120000/(window.frameAudit[120]-window.frameAudit[0])" completionHandler:^(NSNumber *rate, NSError *failure) {
                if (!failure && rate.doubleValue > 0) NSLog(@"overview animation callbacks %.1f Hz", rate.doubleValue);
                else NSLog(@"frame timing unavailable");
            }];
        }
        [view evaluateJavaScript:@"(() => { const c=document.querySelector('.content');return [document.documentElement.lang,c.clientWidth,c.scrollWidth,c.clientHeight,c.scrollHeight,getComputedStyle(document.querySelector('h1')).fontSize] })()" completionHandler:^(id result, NSError *failure){
            if (!failure) NSLog(@"screen %@ %@",pages[i],[result componentsJoinedByString:@","]);
        }];
        [view takeSnapshotWithConfiguration:nil completionHandler:^(NSImage *image, NSError *error) {
            if (!image) {NSLog(@"snapshot failed %@",error);return;}
            NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithData:image.TIFFRepresentation];
            NSString *folder = NSProcessInfo.processInfo.environment[@"EVY_SCREENSHOTS"];
            NSString *file = [folder stringByAppendingPathComponent:[pages[i] stringByAppendingString:@".png"]];
            NSError *writeError = nil;
            if (![[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:file options:NSDataWritingWithoutOverwriting error:&writeError]) {
                NSLog(@"snapshot write failed %@",writeError);
                return;
            }
            inspect(view,i+1,0,NO);
        }];
    }];
}
static void inspectMaterial(NSView *view) {
    if ([view isKindOfClass:NSVisualEffectView.class]) {
        NSVisualEffectView *effect = (NSVisualEffectView *)view;
        NSLog(@"native effect material %ld, behind window %d, hidden %d", (long)effect.material,
            effect.blendingMode == NSVisualEffectBlendingModeBehindWindow, effect.hidden);
    }
    for (NSView *child in view.subviews) inspectMaterial(child);
}
void evy_audit(void *ptr) {
    WKWebView *view = (__bridge WKWebView *)ptr;
    if (NSProcessInfo.processInfo.environment[@"EVY_SCREENSHOTS"]) {
        dispatch_async(dispatch_get_main_queue(), ^{
            NSWindow *window = view.window;
            NSLog(@"window opaque %d, reduce transparency %d, reduce motion %d",
                window.opaque, NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceTransparency,
                NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion);
            inspectMaterial(window.contentView.superview);
            inspect(view,0,0,NO);
        });
    }
}
