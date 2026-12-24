/* 在这里登记你自己的动态 CG，素材文件放在本文件夹。写法见 README「加入自己的动态 CG」。
 * 登记后会出现在「CG 鉴赏」，也可以在剧本里用 @cg <id> <差分序号> 调用。 */
window.CUSTOM_CGS = [
  // 视频：
  // { id: 'my_video', title: '我的视频 CG', type: 'video', unlocked: true,
  //   variants: [{ name: '第一段', src: 'part1.webm' }, { name: '第二段', src: 'part2.webm' }] },

  // 序列帧（frame_001.png 到 frame_024.png）：
  // { id: 'my_frames', title: '我的序列帧', type: 'frames', unlocked: true,
  //   variants: [{ name: '循环', src: 'frame_{n}.png', from: 1, to: 24, pad: 3, fps: 12 }] },

  // 分层图片（类似简易 Live2D）：
  // { id: 'my_layers', title: '我的分层 CG', type: 'layers', unlocked: true,
  //   variants: [{ name: '默认', layers: [
  //     { src: 'bg.png' },
  //     { src: 'body.png', x: 300, y: 80, motion: { type: 'breathe', amp: 0.008, period: 4 } },
  //     { src: 'hair.png', x: 300, y: 80, motion: { type: 'sway', amp: 1.5, period: 5, pivot: [200, 40] } },
  //     { src: 'eyes_closed.png', x: 380, y: 160, motion: { type: 'blink', period: 4 } },
  //   ] }] },
];
