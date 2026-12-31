// Measure the first normal app window. No pixels, titles or window lists are saved.
#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>

static BOOL hasWindow(pid_t pid) {
    NSArray *windows = CFBridgingRelease(CGWindowListCopyWindowInfo(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,
        kCGNullWindowID));
    for (NSDictionary *info in windows) {
        if ([info[(id)kCGWindowOwnerPID] intValue] != pid ||
            [info[(id)kCGWindowLayer] intValue] != 0) continue;
        CGRect bounds;
        if (CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)info[(id)kCGWindowBounds], &bounds)
            && bounds.size.width >= 900 && bounds.size.height >= 620) return YES;
    }
    return NO;
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 2) return 2;
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:argv[1]]].URLByStandardizingPath;
        if (![url.lastPathComponent isEqualToString:@"evytools"]) return 2;
        NSTask *task = [NSTask new];
        task.executableURL = url;
        task.standardOutput = NSFileHandle.fileHandleWithNullDevice;
        task.standardError = NSFileHandle.fileHandleWithNullDevice;
        // Initialize window server access before starting the clock.
        hasWindow(-1);
        double start = NSProcessInfo.processInfo.systemUptime;
        NSError *error = nil;
        if (![task launchAndReturnError:&error]) {
            fprintf(stderr, "launch failed (%ld)\n", (long)error.code);
            return 3;
        }
        double launched = NSProcessInfo.processInfo.systemUptime - start;
        int result = 4;
        while (task.running && NSProcessInfo.processInfo.systemUptime - start < 40) {
            @autoreleasepool {
                if (hasWindow(task.processIdentifier)) {
                    double elapsed = NSProcessInfo.processInfo.systemUptime - start;
                    printf("spawn %.3f s, window %.3f s\n", launched, elapsed);
                    fflush(stdout);
                    result = 0;
                    break;
                }
                [NSThread sleepForTimeInterval:0.02];
            }
        }
        // Allow the startup scan to finish before ending this isolated run.
        if (result == 0) [NSThread sleepForTimeInterval:30];
        if (task.running) [task terminate];
        return result;
    }
}
