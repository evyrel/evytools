#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>

static void inspect(WKWebView *view, NSUInteger i, NSUInteger retry, BOOL waiting) {
    NSArray *pages = @[@"overview",@"efi",@"boot",@"kext",@"hardware",@"diagnostics",@"usb",@"audio",@"graphics",@"disks",@"acpi",@"nvram",@"backups",@"tools",@"help",@"settings"];
    if (i == pages.count || retry > 240) {
        NSLog(@"visual audit stopped at %lu", (unsigned long)i);
        return;
    }
    NSString *script = waiting
        ? @"(() => {const c=document.querySelector('.content'); return !!c && getComputedStyle(c).opacity==='1' && !document.querySelector('[role=status]') && document.fonts.status==='loaded'})()"
        : [NSString stringWithFormat:@"(() => {if(!document.querySelector('.refresh') || document.querySelector('[role=status]'))return false; document.querySelectorAll('nav button')[%lu].click();return true})()", (unsigned long)i];
    [view evaluateJavaScript:script completionHandler:^(id ready, NSError *err) {
        if (err || ![ready boolValue] || !waiting) {
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 500*NSEC_PER_MSEC), dispatch_get_main_queue(), ^{
                inspect(view,i,retry+1,waiting || (!err && [ready boolValue]));
            });
            return;
        }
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
void evy_audit(void *ptr) {
    if (NSProcessInfo.processInfo.environment[@"EVY_SCREENSHOTS"]) inspect((__bridge WKWebView *)ptr,0,0,NO);
}
