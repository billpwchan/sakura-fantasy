// what a visitor whose scene could not start is told, in their language: almost always it is hardware acceleration
export function sorry(e) {
  console.error(e);
  performance.mark('failed', { detail: String((e && e.message) || e) });
  const zh = /^zh/i.test(navigator.language);
  const gpu = /webgl|webgpu|context|adapter|getSupportedExtensions/i.test(String(e));
  if (gpu) return zh ? '这个浏览器没能启动 3D 画面。请在浏览器设置里打开「硬件加速」（图形加速），重启浏览器再试，或者换一台设备打开。' : 'This browser could not start 3D graphics. Turn on hardware (graphics) acceleration in its settings and restart it, or open this page on another device.';
  return zh ? '画面没有加载完，多半是网络中断了。请刷新再试一次。' : 'The scene did not finish loading, most likely because the connection dropped. Please reload the page.';
}
