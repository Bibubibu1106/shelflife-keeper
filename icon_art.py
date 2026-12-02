#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
赏味志 · 日式极简「暖白冰箱 × 鲜期时计倒计时盘」融合图标
设计语言（深泽直人 × 原研哉 MUJI 美学）：
- 亚麻暖灰和纸底色 (#EAE5DC -> #DFD9CE)
- 圆润奶油白双门小冰箱 (#FDFCFA)，配温润胡桃木铜色极简短把手 (#B08455)
- 下门正中融合「鲜期时计」保鲜倒计时圆盘：若竹绿 (#5B7A5E) 保鲜进度圆弧 + 墨黑指针 + 鲜叶叶片
"""

def build_shelflife_icon_svg() -> str:
    return '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <linearGradient id="linenBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#EFECE6"/>
      <stop offset="100%" stop-color="#E0DAD0"/>
    </linearGradient>
    <linearGradient id="fridgeBody" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#FBF9F5"/>
    </linearGradient>
    <filter id="mujiShadow" x="-15%" y="-10%" width="130%" height="135%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#2B2927" flood-opacity="0.10"/>
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#2B2927" flood-opacity="0.06"/>
    </filter>
  </defs>

  <!-- 亚麻暖灰圆角底座 -->
  <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#linenBg)"/>

  <!-- 底部柔和椭圆落影 -->
  <ellipse cx="128" cy="222" rx="58" ry="8" fill="#C5BEB2" opacity="0.65"/>

  <!-- 主体：日式圆角双门冰箱 + 鲜期时计表盘 -->
  <g filter="url(#mujiShadow)">
    <!-- 冰箱圆润柜体 -->
    <rect x="58" y="30" width="140" height="188" rx="34" fill="url(#fridgeBody)" stroke="#D8D2C7" stroke-width="2.5"/>

    <!-- 上下门极简水平分缝线 -->
    <line x1="60" y1="92" x2="196" y2="92" stroke="#E2DDD3" stroke-width="3"/>

    <!-- 左侧两枚胡桃木/黄铜极简竖把手 -->
    <rect x="76" y="52" width="7" height="24" rx="3.5" fill="#B08455"/>
    <rect x="76" y="108" width="7" height="36" rx="3.5" fill="#B08455"/>

    <!-- 融合核心：冰箱主门上的「鲜期时计」倒计时盘 -->
    <g transform="translate(132, 156)">
      <!-- 时计底盘微凹外环 -->
      <circle cx="0" cy="0" r="42" fill="#F7F5F0" stroke="#E4DFD5" stroke-width="2"/>
      <!-- 12点与6点微刻度 -->
      <circle cx="0" cy="-33" r="2" fill="#A6A096"/>
      <circle cx="-33" cy="0" r="2" fill="#A6A096"/>
      <circle cx="0" cy="33" r="2" fill="#A6A096"/>

      <!-- 若竹绿保鲜剩余期圆弧 (从12点顺时针至8点方向) -->
      <path d="M 0 -42 A 42 42 0 1 1 -36.37 21" fill="none" stroke="#5B7A5E" stroke-width="6.5" stroke-linecap="round"/>

      <!-- 墨黑分针 (指向12点) -->
      <line x1="0" y1="0" x2="0" y2="-24" stroke="#2B2927" stroke-width="4.5" stroke-linecap="round"/>

      <!-- 化作时针的若竹绿保鲜嫩叶 (指向右侧) -->
      <path d="M 0 0 C 10 -10 24 -10 30 0 C 24 10 10 10 0 0 Z" fill="#5B7A5E"/>

      <!-- 中心轴芯 -->
      <circle cx="0" cy="0" r="4.5" fill="#2B2927"/>
    </g>
  </g>
</svg>'''
