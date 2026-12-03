const std = @import("std");

pub fn fail(msg: []const u8) noreturn {
    std.io.getStdErr().writer().print("error: {s}\n", .{msg}) catch {}; // unschmuck-ok: swallowed-error stderr is the last place to report to
    std.process.exit(1);
}
