export default {
  schema: 1,
  companions: [
    { repo: "https://github.com/yoimiya-kokomi/miao-plugin", ref: "f57549fc7142ebee7e1a7597eb8017fe8e687c49", dir: "miao-plugin" },
    { repo: "https://github.com/Hyposelenia-Moon/Meta-Plugin", ref: "19172626cd0459d29786186bd0072a9d28ea1585", dir: "Meta-Plugin" },
  ],
  identity: {
    selfId: "10000001",
    masterId: "10000002",
    groups: [{
      id: "200000001", name: "CI 测试群",
      members: [
        { id: "10000002", nickname: "主人", role: "owner" },
        { id: "10000003", nickname: "成员甲", role: "member" },
        { id: "10000004", nickname: "成员乙", role: "member" },
        { id: "10000005", nickname: "其他机器人", role: "member" },
      ],
    }],
    friends: [{ id: "10000003", nickname: "成员甲" }],
  },
  e2e: { dirs: ["test/e2e"], timeouts: { scenario: 60000, expect: 20000 } },
}
