/**
 * 组件层的过渡类型。
 *
 * `client/panel/**` 与 `client/views/**` 里大量 `React.createElement(Comp, props)`，
 * 组件 props 至今是隐式 any。严格写法要为几百个组件逐个声明 props interface，
 * 工作量会吃掉 P7 的一半，所以先留一个**显式登记**的宽松出口。
 *
 * 约束：只允许上面两个目录引用；每把一个组件的 props 收紧成 interface，
 * 就同时删掉它这一处使用点，全部收完把这个类型本身也删掉。
 */
export type LooseProps = Record<string, unknown>;
