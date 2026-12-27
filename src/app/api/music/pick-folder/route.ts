import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const dynamic = "force-dynamic";

/**
 * 调起本机系统原生文件夹选择框（仅本地桌面服务可用）：
 * - macOS: osascript choose folder
 * - Windows: PowerShell Shell.Application BrowseForFolder
 * - Linux: zenity / kdialog
 * 若取消选择返回 { ok: true, cancelled: true }。
 */
export async function POST() {
  try {
    if (process.platform === "darwin") {
      const { stdout } = await execFileAsync(
        "osascript",
        ["-e", 'POSIX path of (choose folder with prompt "选择要导入墨池的本地音乐文件夹")'],
        { timeout: 120_000 },
      );
      const dirPath = stdout.trim().replace(/\/+$/, "") || "/";
      return Response.json({ ok: true, dirPath });
    }

    if (process.platform === "win32") {
      const psScript = [
        "Add-Type -AssemblyName System.Windows.Forms;",
        "$d = New-Object System.Windows.Forms.FolderBrowserDialog;",
        "$d.Description = '选择要导入墨池的本地音乐文件夹';",
        "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }",
      ].join(" ");
      const { stdout } = await execFileAsync(
        "powershell",
        ["-NoProfile", "-STA", "-Command", psScript],
        { timeout: 120_000 },
      );
      const dirPath = stdout.trim();
      if (!dirPath) return Response.json({ ok: true, cancelled: true });
      return Response.json({ ok: true, dirPath });
    }

    // Linux 尝试 zenity
    const { stdout } = await execFileAsync(
      "zenity",
      ["--file-selection", "--directory", "--title=选择本地音乐文件夹"],
      { timeout: 120_000 },
    );
    const dirPath = stdout.trim();
    if (!dirPath) return Response.json({ ok: true, cancelled: true });
    return Response.json({ ok: true, dirPath });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // macOS 用户点击取消：error code -128 / User canceled
    if (msg.includes("-128") || /cancel/i.test(msg)) {
      return Response.json({ ok: true, cancelled: true });
    }
    return Response.json(
      { ok: false, error: "无法调起系统文件夹选择框，请直接粘贴本地文件夹路径或拖拽文件夹导入" },
      { status: 500 },
    );
  }
}
