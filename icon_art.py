#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
赏味志 · 日式清爽蓝「白磁冰箱 × 鲜期时计倒计时盘」图标
设计语言（日式空色・水浅葱・白磁极简风）：
- 清爽晴空冰蓝渐变底座 (#E0F1FA -> #BDE0F4)
- 纯净白磁双门圆角冰箱 (#FFFFFF -> #F6FBFE)，配清透雾蓝极简短把手 (#5692B8)
- 下门正中融合「鲜期时计」倒计时圆盘：晴空蔚蓝 (#2E82C4) 保鲜进度圆弧 + 深海墨蓝指针 (#1B3042) + 水蓝保鲜嫩叶 (#3894D4)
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
      <stop offset="100%" stop-color="#F5FAFD"/>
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

  <!-- 主体：日式白磁双门冰箱 + 鲜期时计表盘 -->
  <g filter="url(#airyShadow)">
    <!-- 冰箱圆润柜体 -->
    <rect x="58" y="30" width="140" height="188" rx="34" fill="url(#fridgeBody)" stroke="#C2DDF0" stroke-width="2.5"/>

    <!-- 上下门极简水平分缝线 -->
    <line x1="60" y1="92" x2="196" y2="92" stroke="#D8EAF6" stroke-width="3"/>

    <!-- 左侧两枚雾蓝极简竖把手 -->
    <rect x="76" y="52" width="7" height="24" rx="3.5" fill="#5692B8"/>
    <rect x="76" y="108" width="7" height="36" rx="3.5" fill="#5692B8"/>

    <!-- 融合核心：冰箱主门上的「鲜期时计」倒计时盘 -->
    <g transform="translate(132, 156)">
      <!-- 时计底盘微凹冰白外环 -->
      <circle cx="0" cy="0" r="42" fill="#F2F8FC" stroke="#D2E6F4" stroke-width="2"/>
      <!-- 12点与6点微刻度 -->
      <circle cx="0" cy="-33" r="2" fill="#8AB4D0"/>
      <circle cx="-33" cy="0" r="2" fill="#8AB4D0"/>
      <circle cx="0" cy="33" r="2" fill="#8AB4D0"/>

      <!-- 晴空蔚蓝保鲜剩余期圆弧 (从12点顺时针至8点方向) -->
      <path d="M 0 -42 A 42 42 0 1 1 -36.37 21" fill="none" stroke="#2E82C4" stroke-width="6.5" stroke-linecap="round"/>

      <!-- 深海墨蓝分针 (指向12点) -->
      <line x1="0" y1="0" x2="0" y2="-24" stroke="#1B3042" stroke-width="4.5" stroke-linecap="round"/>

      <!-- 化作时针的清爽水蓝保鲜嫩叶 (指向右侧) -->
      <path d="M 0 0 C 10 -10 24 -10 30 0 C 24 10 10 10 0 0 Z" fill="#3894D4"/>

      <!-- 中心轴芯 -->
      <circle cx="0" cy="0" r="4.5" fill="#1B3042"/>
    </g>
  </g>
</svg>'''
