import { customerCodes } from '../Config';

const thankYou = [
    '带着这份香味，去送下一封信啦！',
    '这回散步，有零食和你作伴了。',
    '忙了一早上，正好歇口气！',
    '这一路，数你家的焦糖最香。',
    '等我收好针线，咱们一起吃！',
    '小朋友们的分享会有点心啦！',
    '送你一束小雏菊，谢谢你的心意。',
    '下一班船开前，正好能歇一会儿。',
    '我把这份甜带回果园去。',
    '这下，读书会的茶点有着落了。',
    '新烧好的盘子，正好装下这些！',
    '灯光暗下来，电影就要开场啦！',
    '街坊们的心意，都在这里了。',
];
const replies: Record<string, string> = {
    R2: '今晚两个人都有份了，辛苦啦！',
    F1: '这股焦糖香，一路都忘不了。',
    B2: '看老照片！长桌上还有咱家的草莓爆米花球呢。',
    Q1: '六种点心凑齐啦，咱们再摆一次长桌吧！',
};

export function customerReply(orderId: string) {
    return replies[orderId] ?? thankYou[customerCodes.indexOf(orderId[0])];
}
