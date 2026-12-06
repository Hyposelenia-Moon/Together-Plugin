/** 锅巴 schema：路线查询 */
export function getSchema() {
  return [
    { label: "路线查询", component: "SOFT_GROUP_BEGIN" },
    {
      field: "route.enabled",
      label: "启用路线查询",
      bottomHelpMessage: "关掉后 #路线 与五条总览命令都不响应；路线图是静态图片，不依赖 miao",
      component: "Switch",
    },
  ]
}
