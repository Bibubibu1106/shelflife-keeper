#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
赏味志 · 日式清爽蓝底 + 白磁冰箱 + 暖珀钟表圈 + 翠绿鲜叶指针 图标
设计亮点：
- 底座：日式清爽晴空冰蓝渐变 (#E3F2FA -> #B0D8F0)
- 冰箱：纯净白磁双门圆角冰箱 (#FFFFFF)，配温润浅木金竖把手 (#C98E4E)
- 钟表表盘：暖米白底盘 (#FFFDF8) + 暖琥珀金倒计时圆弧 (#E08A3C)，与清爽蓝底形成冷暖撞色点睛
- 钟表内的叶子：自然生机翠绿色 (#349B60 -> #28824E) 绿叶指针 + 嫩叶脉络
"""

def build_shelflife_icon_svg() -> str:
    return '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <defs>
    <linearGradient id="skyBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#E3F2FA"/>
      <stop offset="55%" stop-color="#CBE7F7"/>
      <stop offset="100%" stop-color="#B0D8F0"/>
    </linearGradient>
    <linearGradient id="fridgeBody" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF"/>
      <stop offset="100%" stop-color="#F7FBFE"/>
    </linearGradient>
    <linearGradient id="greenLeafGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#48B876"/>
      <stop offset="100%" stop-color="#28854E"/>
    </linearGradient>
    <filter id="airyShadow" x="-15%" y="-10%" width="130%" height="135%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#1B496B" flood-opacity="0.14"/>
      <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#1B3042" flood-opacity="0.06"/>
    </filter>
  </defs>

  <!-- 日式清爽晴空蓝圆角底座 -->
  <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#skyBg)"/>

  <!-- 底部冰蓝柔和椭圆落影 -->
  <ellipse cx="128" cy="222" rx="58" ry="8" fill="#8BBCE0" opacity="0.55"/>

  <!-- 主体：日式白磁双门冰箱 + 暖珀钟表盘 + 绿叶指针 -->
  <g filter="url(#airyShadow)">
    <!-- 冰箱圆润柜体 -->
    <rect x="58" y="30" width="140" height="188" rx="34" fill="url(#fridgeBody)" stroke="#C2DDF0" stroke-width="2.5"/>

    <!-- 上下门极简水平分缝线 -->
    <line x1="60" y1="92" x2="196" y2="92" stroke="#D8EAF6" stroke-width="3"/>

    <!-- 左侧两枚暖木金极简竖把手 -->
    <rect x="76" y="52" width="7" height="24" rx="3.5" fill="#C98E4E"/>
    <rect x="76" y="108" width="7" height="36" rx="3.5" fill="#C98E4E"/>

    <!-- 融合核心：冰箱主门上的「鲜期时计」钟表盘（暖琥珀金表圈 + 翠绿鲜叶） -->
    <g transform="translate(132, 156)">
      <!-- 时计暖白底盘 -->
      <circle cx="0" cy="0" r="42" fill="#FFFDF8" stroke="#EFE4D2" stroke-width="2.5"/>
      <!-- 12点、6点、9点暖色刻度 -->
      <circle cx="0" cy="-33" r="2.2" fill="#C9A87C"/>
      <circle cx="-33" cy="0" r="2.2" fill="#C9A87C"/>
      <circle cx="0" cy="33" r="2.2" fill="#C9A87C"/>

      <!-- 暖琥珀橙金钟表倒计时圆弧 (与蓝色背景形成温暖跳色对比) -->
      <path d="M 0 -42 A 42 42 0 1 1 -36.37 21" fill="none" stroke="#E08A3C" stroke-width="6.5" stroke-linecap="round"/>

      <!-- 深炭褐分针 (指向12点) -->
      <line x1="0" y1="0" x2="0" y2="-24" stroke="#2D3134" stroke-width="4.5" stroke-linecap="round"/>

      <!-- 化作时针的翠绿色鲜叶 (指向右侧，带叶脉) -->
      <path d="M 0 0 C 10 -12 26 -12 33 0 C 26 12 10 12 0 0 Z" fill="url(#greenLeafGrad)"/>
      <path d="M 5 0 H 24" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" opacity="0.8"/>

      <!-- 中心轴芯 -->
      <circle cx="0" cy="0" r="4.5" fill="#2D3134"/>
    </g>
  </g>
</svg>'''
