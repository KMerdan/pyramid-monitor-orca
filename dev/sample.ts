import type { Snapshot } from '../plugin/src/view.ts'

// Hand-authored layout data. These values never originate from a workspace.
export const simulated: Snapshot = {
  kind: 'snapshot',
  project: '订单服务',
  branch: 'demo/refunds',
  observed: '周三 14:32',
  pages: {
    monitor: {
      caption: '下一步',
      headline: '验证退款流程',
      note: '还差一项退款超时测试，完成后可提交复核。',
      emphasis: 'normal',
      section: '交付进度',
      rows: [
        { label: '验收关卡', value: '1 / 2', percent: 50 },
        { label: '已验证', value: '6 / 8', percent: 75 },
        { label: '已实现', value: '7 / 8', percent: 87.5 },
      ],
    },
    quality: {
      caption: '待补测',
      headline: '覆盖率 88%',
      note: '目标 90%。还需覆盖订单退款的超时分支。',
      emphasis: 'attention',
      section: '质量检查',
      rows: [
        { label: '变更行覆盖', value: '44 / 50', percent: 88 },
        { label: '已运行测试', value: '36 项通过' },
        { label: '独立审计', value: '等待复核' },
      ],
    },
    performance: {
      caption: '已计量用量',
      headline: '18,420 Token',
      note: '执行用量最高。测试阶段只有估算。',
      emphasis: 'normal',
      section: '阶段用量',
      rows: [
        { label: '规划', value: '3,420' },
        { label: '执行', value: '15,000' },
        { label: '测试', value: '约 4,200' },
        { label: '审计', value: '未知' },
        { label: '建议', value: '未知' },
      ],
    },
  },
}
