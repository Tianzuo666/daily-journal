import type { Category } from './domain'

export const categoryIcons: Record<string, string> = {
  meal: '餐饮', logistics: '交通', 'shopping-cart-o': '购物', 'home-o': '居家', 'play-circle-o': '娱乐',
  'gold-coin-o': '工资', 'award-o': '奖金', 'balance-o': '钱包', 'birthday-cake-o': '生日', 'gift-o': '礼物',
  'friends-o': '人情', 'phone-o': '通讯', 'music-o': '音乐', 'photo-o': '照片', 'tv-o': '电视',
  'hotel-o': '酒店', 'bag-o': '服饰', 'shop-o': '商店', 'bulb-o': '电费', 'flower-o': '鲜花',
  'like-o': '爱心', 'diamond-o': '首饰', 'vip-card-o': '会员', 'calendar-o': '日历', 'service-o': '服务',
  'desktop-o': '电脑', 'umbrella-circle': '保险', 'shield-o': '保障', 'location-o': '出行', 'guide-o': '旅行',
  'notes-o': '学习', 'newspaper-o': '阅读', 'coupon-o': '优惠', 'cash-o': '现金', 'chart-trending-o': '投资',
  'credit-pay': '信用卡', 'discount-o': '折扣', 'star-o': '收藏', 'smile-o': '休闲', 'more-o': '其他',
}
export const categoryColors = ['#d58a31','#318ac1','#956bcb','#19947b','#da6471','#469c46','#5473d6','#be669c','#9c7454','#657786','#cc6539','#148fa3']
export function iconFor(category?: Category) {
  if (category?.icon && Object.hasOwn(categoryIcons, category.icon)) return category.icon
  return Object.keys(categoryIcons).find(key => categoryIcons[key] === category?.name) || 'more-o'
}
export const colorFor = (category?: Category) => category?.color || categoryColors[(category?.position ?? 0) % categoryColors.length]
