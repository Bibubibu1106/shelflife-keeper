#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
物期管家 (ShelfLife Keeper) · 储物柜保质 Icon 生成器
设计元素：
- 圆润微透的翡翠薄荷 -> 冰川蓝深邃渐变底色
- 精致双层分格储物柜 / 冰箱格（上层冰晶冷藏格 + 下层储物抽屉格 + 金属把手）
- 右下角悬浮「保质期护盾 + 翠绿保鲜叶 / 倒计时刻度」徽章
"""

def build_shelflife_icon_svg() -> str:
    return '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0F766E"/>
      <stop offset="52%" stop-color="#0D9488"/>
      <stop offset="100%" stop-color="#0284C7"/>
    </linearGradient>
    <linearGradient id="cabGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#ECFEFF"/>
    </linearGradient>
    <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#10B981"/>
      <stop offset="100%" stop-color="#059669"/>
    </linearGradient>
    <linearGradient id="amberGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FBBF24"/>
      <stop offset="100%" stop-color="#F59E0B"/>
    </linearGradient>
    <filter id="softShadow" x="-12%" y="-12%" width="124%" height="128%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#042F2E" flood-opacity="0.32"/>
    </filter>
  </defs>

  <!-- 圆角背景 -->
  <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#bgGrad)"/>

  <!-- 顶部柔和反光 -->
  <ellipse cx="128" cy="42" rx="92" ry="28" fill="#FFFFFF" opacity="0.12"/>

  <!-- 主体：双层分格储物柜 / 保鲜柜 -->
  <g filter="url(#softShadow)">
    <!-- 柜体外壳 -->
    <rect x="46" y="36" width="144" height="176" rx="26" fill="url(#cabGrad)" stroke="#CCFBF1" stroke-width="3"/>

    <!-- 上层：冰晶保鲜双格（左：牛奶瓶贴纸，右：保鲜果蔬/护肤瓶） -->
    <rect x="58" y="48" width="56" height="68" rx="12" fill="#E0F2FE"/>
    <rect x="122" y="48" width="56" height="68" rx="12" fill="#CCFBF1"/>

    <!-- 左上格内：迷你牛奶盒贴纸 -->
    <path d="M77 68 L86 58 L95 68 L95 104 L77 104 Z" fill="#FFFFFF" stroke="#0284C7" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="80" y="77" width="12" height="14" rx="3" fill="#38BDF8"/>

    <!-- 右上格内：精致精华滴管瓶贴纸 -->
    <rect x="145" y="57" width="10" height="8" rx="2" fill="#0F766E"/>
    <rect x="140" y="65" width="20" height="39" rx="6" fill="#FFFFFF" stroke="#0D9488" stroke-width="2.5"/>
    <circle cx="150" cy="84" r="5" fill="#34D399"/>

    <!-- 分隔腰线与柜门把手 -->
    <line x1="54" y1="126" x2="182" y2="126" stroke="#99F6E4" stroke-width="4" stroke-linecap="round"/>

    <!-- 下层：分格储物柜抽屉 -->
    <rect x="58" y="136" width="120" height="62" rx="14" fill="#F0FDFA" stroke="#99F6E4" stroke-width="2"/>
    <!-- 抽屉拉手 -->
    <rect x="100" y="150" width="36" height="8" rx="4" fill="#0D9488"/>
    <!-- 抽屉内保质期进度条示意 -->
    <rect x="74" y="172" width="88" height="10" rx="5" fill="#CCFBF1"/>
    <rect x="74" y="172" width="60" height="10" rx="5" fill="url(#amberGrad)"/>
  </g>

  <!-- 右下角：保质期护盾 + 倒计时时钟与鲜叶徽章 -->
  <g filter="url(#softShadow)" transform="translate(138, 134)">
    <path d="M44 8 L80 22 V52 C80 76 64 94 44 102 C24 94 8 76 8 52 V22 Z" fill="url(#shieldGrad)" stroke="#FFFFFF" stroke-width="5" stroke-linejoin="round"/>
    <!-- 护盾内时钟圆环与指针 -->
    <circle cx="44" cy="53" r="20" fill="none" stroke="#FFFFFF" stroke-width="4.5" opacity="0.95"/>
    <path d="M44 42 V53 L52 58" fill="none" stroke="#FEF08A" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- 右上保鲜小嫩叶 -->
    <path d="M58 26 C68 20 76 26 72 36 C68 44 58 40 58 26 Z" fill="#A7F3D0"/>
  </g>
</svg>'''
