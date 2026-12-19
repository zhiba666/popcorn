export type Item = {
    kind: 'source' | 'goods' | 'seal' | 'souvenir' | 'building';
    product: number;
    level: number;
};

export type Order = {
    id: string;
    title: string;
    request: string;
    needs: { product: number; level: number; count: number }[];
    gold: number;
    material: number;
    amount: number;
    // Earliest open product index, or productNames.length for the celebration.
    stage: number;
};

export const productNames = ['黄油', '焦糖', '草莓球', '坚果棒', '华夫脆筒', '巧克力方'];
export const productTitles = ['黄油爆米花', '焦糖爆米花', '草莓爆米花球', '坚果爆米花棒', '华夫爆米花脆筒', '巧克力爆米花方'];
export const crops = ['玉米', '鲜奶', '甘蔗', '草莓', '坚果', '小麦', '可可'];
export const materials = [
    ['木片', '木板', '木梁', '木构件'],
    ['碎石', '石砖', '石柱', '石构件'],
    ['铁片', '铁条', '铁架', '铁构件'],
];
export const columns = 7;
export const center = 31;

// Product indices follow the factory unlock order. A dot is an open cell.
const layout = [
    '原6 原6 原7 焦3 球3 焦6 焦6',
    '焦5 焦3 焦1 焦2 球3 球2 球5',
    '原5 原1 .  .  .  球1 焦7',
    '夹6 原2 .  .  .  棒1 棒5',
    '夹6 原3 .  发 .  棒2 球6',
    '夹7 原3 .  .  .  棒3 球6',
    '薄6 夹1 .  .  .  棒3 球7',
    '夹5 夹2 夹3 薄2 薄1 薄3 薄5',
    '薄7 薄6 夹3 薄3 棒6 棒6 棒7',
];

export function initialBoard(): (Item | null)[] {
    return layout.join(' ').split(/\s+/).map((cell): Item | null => {
        if (cell === '.') return null;
        if (cell === '发') return { kind: 'source', product: 0, level: 1 };
        return { kind: 'seal', product: '原焦球棒薄夹'.indexOf(cell[0]), level: Number(cell[1]) };
    });
}

// Rewards are indexed by the actual level of the newly created item or star.
// Rank-ups preserve the income of the merges they skip, even with the full album bonus.
export const fireGold = [0, 1, 10, 28, 80, 225, 650, 1800];
export const mergeGold = [0, 0, 2, 6, 18, 54, 162, 400, 1000, 2400, 6000, 15000, 37500];
export const maxGoodsLevel = mergeGold.length - 1;
export const starGold = [0, 100, 300, 1000, 3000, 8000];
// Preserve the opening five customers' rewards when extending their chains.
export function starReward(code: string, stars: number): number {
    return stars === 1 && ['R', 'B', 'D', 'F', 'L'].includes(code) ? 150 : starGold[stars];
}
export const productionReward = { customers: 2, seconds: 60 };
const deliveryRates = [900, 900, 1100, 1250, 1500, 1700, 2000];

export const starThresholds = [1, 3, 5, 6, 7];
const customers: [string, string, number[]][] = [
    ['R', '兔快递员', starThresholds],
    ['B', '熊邻居', starThresholds],
    ['D', '狗修车匠', starThresholds],
    ['F', '狐狸旅行者', starThresholds],
    ['L', '松鼠裁缝', starThresholds],
    ['N', '猫老师', [1, 3, 4, 5, 6]],
    ['H', '刺猬花店主', starThresholds],
    ['T', '水獭摆渡员', [1, 3, 5, 7, 8]],
    ['G', '山羊果园主', [1, 3, 5, 7, 8]],
    ['U', '猫头鹰图书管理员', [1, 3, 5, 7, 9]],
    ['V', '獾陶艺师', [1, 3, 5, 7, 8]],
    ['Q', '小熊猫放映员', [1, 3, 5, 7, 9]],
    ['J', '鹿街区活动策划', [1, 2, 3, 4, 6]],
];
export const customerCodes = customers.map(c => c[0]).join('');
export const customerNames = customers.map(c => c[1]);

export function thresholdsFor(code: string): number[] {
    return customers.find(c => c[0] === code)?.[2] ?? [];
}

const [original, caramel, ball, stick, crisp, square] = productNames.map((_, product) =>
    (level: number, count = 1) => ({ product, level, count }));

// Stage is explicit even when a recipe only calls for earlier products.
function order(id: string, title: string, request: string, stage: number, needs: Order['needs']): Order {
    const equivalent = needs.reduce((sum, n) => sum + n.count * 2 ** (n.level - 6), 0);
    // Rewards are tied to the visitor and their visit number, independent of delivery order.
    const material = (customerCodes.indexOf(id[0]) + Number(id.slice(1)) - 1) % materials.length;
    const amount = stage < 2 ? 4 : stage < 5 ? 6 : 8;
    return { id, title, request, stage, needs, material, amount, gold: deliveryRates[stage] * equivalent };
}

export const secondOrders: Order[] = [
    order('R1', '东街第一站', '送快递的第一站，想尝尝你家的黄油爆米花！', 0, [original(6)]),
    order('R2', '晚班搭档', '今晚多了个搭档，来两桶黄油爆米花可以吗？', 0, [original(6, 2)]),
    order('R3', '河边慢慢吃', '今天收工早，去河边慢慢吃。', 0, [original(7)]),
    order('R4', '周末替班包', '周末替班，带桶大的分给大家！', 0, [original(8)]),
    order('B1', '散步回家', '听兔子说，这里的黄油爆米花特别香。', 0, [original(6)]),
    order('B2', '翻相册的午后', '边翻相册边吃，两种口味都来一份吧！', 1, [original(6), caramel(6)]),
    order('B3', '照片里的老街', '老街的爆米花，也是这个香味。', 1, [original(7), caramel(6)]),
    order('D1', '修车间午休', '扳手先放一放，午休来点黄油爆米花！', 0, [original(7)]),
    order('D2', '两位学徒', '今天两个徒弟都来帮忙，一人一份。', 0, [original(6, 2)]),
    order('F1', '到了先歇脚', '闻到焦糖香了！能给我来一份吗？', 1, [caramel(6)]),
    order('F2', '寄回家的伴手礼', '回程路上，带一份焦糖给朋友。', 1, [caramel(7)]),
    order('F3', '周边路线补给', '下一站有点远，两种口味都带上！', 1, [caramel(7), original(6)]),
    order('L1', '收好线轴再来', '针线收好啦，终于能吃点甜的了。', 1, [caramel(6)]),
    order('L2', '邻桌也留一份', '隔壁桌也闻到香味了，多来一份！', 1, [caramel(6, 2)]),

    order('R5', '东街周末加班', '东街今天加班，收件台也留一桶吧。', 2, [original(9)]),
    order('R6', '河边的两位新朋友', '河边多了两位饭友，带点草莓球给他们尝尝。', 2, [original(7), ball(8)]),
    order('B4', '相册里添了新面孔', '看，新邻居也来拍合照了！', 2, [original(7), ball(7)]),
    order('D3', '修车棚的收工饭', '收工啦！拉下卷帘门就开吃。', 2, [original(8)]),
    order('F4', '新路线的点心袋', '新路线有段上坡，带两样点心歇脚。', 2, [caramel(7), ball(6)]),
    order('L3', '余布做的小口袋', '剩下的花布，正好能缝个点心袋。', 2, [caramel(7), ball(6)]),
    order('L4', '口袋终于缝好了', '袋子缝好啦！试试能装多少？', 2, [caramel(8), ball(7)]),
    order('N1', '课后的第一袋', '下课铃响了，孩子们想尝尝草莓爆米花球。', 2, [ball(6)]),
    order('N2', '观察小队的点心', '观察小队要出发啦，带些草莓球。', 2, [ball(7)]),
    order('N3', '小院里的分享会', '今天的发现，大家边吃边讲吧。', 2, [ball(6), original(6)]),
    order('N4', '校舍修缮的午后', '补屋顶的师傅们还没歇过呢。', 2, [ball(8)]),
    order('H1', '窗边试一口', '想坐在花窗边，尝一颗圆圆的点心。', 2, [ball(6)]),
    order('H2', '花店小聚', '花都包好了，就差聚会的小甜点。', 2, [ball(7), caramel(6)]),
    order('H3', '给隔壁留一份', '隔壁帮忙浇了花，给她也留一份。', 2, [ball(6), caramel(6)]),
    order('H4', '两场婚礼的伴手礼', '两场婚礼撞在一天，帮我分开装吧。', 2, [ball(7), caramel(7)]),

    order('B5', '把旧照片分给大家', '洗了好多老照片，咱们边吃边分吧。', 3, [original(8), caramel(7)]),
    order('D4', '车铃又响起来', '铃铛修好了，听听，和新的一样！', 3, [stick(7), original(7)]),
    order('F5', '寄远一点的伴手礼', '这次寄得远，帮我把盒子扎紧点。', 3, [caramel(8), ball(8)]),
    order('L5', '几位学徒的茶歇', '学徒们刚学会锁边，今天早点歇。', 3, [caramel(9), ball(8)]),
    order('N5', '树荫下的小课间', '树荫刚好够一班孩子，来点小点心。', 3, [ball(6), original(6), stick(6)]),
    order('H5', '关店后留一份', '花店要打烊啦，这份留给我自己。', 3, [ball(6), stick(6)]),
    order('T1', '第一班靠岸', '头班船刚靠岸，坚果爆米花棒能带上船吗？', 3, [stick(6)]),
    order('T2', '两岸各留一袋', '河这边一袋，那边也等着一袋呢。', 3, [stick(6, 2)]),
    order('T3', '夜航搭档的口味', '搭档爱吃黄油爆米花，我想吃坚果棒。', 3, [stick(7), original(6)]),
    order('T4', '修码头的帮手们', '换木板的帮手们快上岸了！', 3, [stick(8), original(7)]),
    order('T5', '最后一班后的点心', '末班船开完，留根坚果爆米花棒陪我看水吧。', 3, [stick(6)]),
    order('T6', '渡口节日分装', '两岸都要过节，等我把点心分好。', 3, [stick(8), original(8)]),
    order('G1', '树荫下歇脚', '树下凉快，带袋坚果爆米花棒去歇脚。', 3, [stick(6)]),
    order('G2', '两组工人的午休', '东边西边各一组人，麻烦装两袋。', 3, [stick(7, 2)]),
    order('G3', '午后的一点甜口', '午后的茶有点涩，配点焦糖正好。', 3, [stick(6), caramel(6)]),
    order('G4', '采收日的分装箱', '果子装箱啦！点心放最上头。', 3, [stick(7), caramel(7)]),
    order('G5', '老树下的那一份', '老树下有个老位置，给我留一份。', 3, [caramel(7)]),
    order('G6', '果园开放日', '果园开门迎客，想摆两样点心。', 3, [stick(7, 2), caramel(7)]),

    order('R7', '整条街的问候', '今天换我送点心，挨家挨户说声谢谢！', 4, [original(10), ball(8)]),
    order('D5', '旧收音机的那首歌', '旧收音机里，居然还在放那首歌。', 4, [stick(9), original(8)]),
    order('F6', '在地图上留下记号', '地图上这颗星，画的就是你家店。', 4, [caramel(10), ball(8)]),
    order('L6', '街坊的旧衣新样', '旧衣裳改好啦，试衣时请大家吃点甜的。', 4, [caramel(9), ball(8), crisp(7)]),
    order('N6', '校庆分享箱', '校庆的分享箱，孩子们点名要你家的草莓球！', 4, [ball(10)]),
    order('H6', '街角花市开张', '花市头一天，来点甜香招呼街坊。', 4, [ball(9), caramel(8)]),
    order('T7', '靠岸看晚霞', '今天不赶船，陪我在岸边坐一会儿吧。', 4, [crisp(6), stick(6)]),
    order('T8', '通宵夜航补给', '今夜渡船不停，给每一班都带上点心。', 4, [stick(10), original(9)]),
    order('G7', '雨后收好工具', '雨停了，收好梯子就开吃。', 4, [crisp(6), caramel(7)]),
    order('G8', '两片果园的收获礼', '两边果园都丰收了，三样点心一起装！', 4, [stick(9), caramel(9), ball(9)]),
    order('U1', '归架后的这一份', '书都归架了，来一片华夫脆筒吧。', 4, [crisp(6)]),
    order('U2', '不用再认招牌', '闻到熟悉的香味，抬头就到你家了。', 4, [crisp(7), original(6)]),
    order('U3', '读完这一章', '这一章还很长，华夫脆筒得备两份。', 4, [crisp(7, 2)]),
    order('U4', '抄在小本上的树影', '树影落在书页上，我把它描下来了。', 4, [crisp(8), original(7)]),
    order('V1', '洗净泥，再带走', '等我洗掉手上的泥，再拿华夫脆筒。', 4, [crisp(6)]),
    order('V2', '袖口的泥点', '袖口还沾着泥，劳驾帮我包好。', 4, [crisp(6), caramel(6)]),
    order('V3', '第一只歪杯', '第一只杯子有点歪，倒能盛不少点心。', 4, [crisp(7), caramel(7)]),
    order('V4', '拇指留下的位置', '杯把留了个小窝，拇指正好搁进去。', 4, [crisp(8), caramel(7)]),

    order('B6', '街道变了，朋友还在', '街口的店换了，长椅上的人还在。', 5, [original(8), caramel(8), square(6)]),
    order('B7', '给相册留一张合影', '相册最后一页，想留给咱俩。', 5, [original(10), caramel(10)]),
    order('D6', '帮整条街修好车', '今儿全街来修车，我请大伙吃点心。', 5, [stick(10), original(9)]),
    order('D7', '收工后一起听完', '别急着关店，咱们把这首歌听完吧。', 5, [stick(7), original(9)]),
    order('F7', '这次带朋友回来', '说了好多回，这次把朋友也带来了！', 5, [caramel(9), square(8)]),
    order('L7', '给自己留一点好时光', '这回轮到我歇了，留点华夫脆筒慢慢吃。', 5, [caramel(9), crisp(9)]),
    order('H7', '把花和问候一起送到', '这束送给你，剩下的咱们一起送吧。', 5, [ball(10), caramel(8)]),
    order('U5', '小本子又夹进书里', '小本又夹进书里了，吃片华夫脆筒再找。', 5, [crisp(9)]),
    order('U6', '同一句话，再读一次', '同一句话，今天读起来却有点甜。', 5, [crisp(8), original(9)]),
    order('U7', '最近喜欢的那一页', '我折了张书签，指给你看我最爱的那页。', 5, [crisp(10), original(8)]),
    order('U8', '想到树下的人', '那棵树下常看书的人，今天也会来吧。', 5, [crisp(8, 2), original(9)]),
    order('U9', '想到哪儿聊到哪儿', '闭馆了，咱们边吃边聊，聊到哪算哪。', 5, [crisp(10), original(10)]),
    order('V5', '给杯子换个地方', '新杯子出窑了，想找两样茶点配它。', 5, [crisp(9), caramel(8)]),
    order('V6', '手还伸向老地方', '伸手又拿了旧杯，配块华夫脆筒吧。', 5, [crisp(10)]),
    order('V7', '带来给你看看', '那个总坐窗边的人，托我带点甜的。', 5, [crisp(8), caramel(7), square(7)]),
    order('V8', '顺手，就是好杯子', '最顺手的杯子送你，咱们喝杯茶吧。', 5, [crisp(10), caramel(9)]),
    order('Q1', '散场后的点心', '散场啦，还有巧克力爆米花方吗？', 5, [square(6)]),
    order('Q2', '认得这个镜头', '你也认得那个镜头？咱俩看的是同一场！', 5, [square(7), original(6)]),
    order('Q3', '最后一排的笑声', '最后一排笑得最响，给他们分两盒。', 5, [square(7, 2)]),
    order('Q4', '给小记起个名字', '胶片盒上得写个名字，边吃边想吧。', 5, [square(8), original(7)]),
    order('Q5', '笑声走得最远', '笑声传到街口，排队的人也想尝鲜。', 5, [square(9), original(8)]),
    order('Q6', '这一页还没写完', '节目册还差一页，来两样点心陪我写。', 5, [square(7), original(8)]),
    order('Q7', '先讲好笑的那段', '今晚先讲个笑话，再给大家发点心。', 5, [square(10), original(8)]),
    order('Q8', '你大概已经猜到了', '下半场你也猜到了？吃完再揭晓！', 5, [square(8), ball(8), original(7)]),
    order('Q9', '散场后再聊两句', '灯亮了，先别走，坐下来再聊两句。', 5, [square(10), original(9)]),

    order('J1', '老街邻里的开席礼', '开席礼分大小两份，给老邻居们留好。', 6, [original(10), original(9), caramel(10), caramel(9)]),
    order('J2', '学校与渡口的分享桌', '学校和渡口各摆一桌，大小份都要。', 6, [ball(10), ball(9), stick(10), stick(9)]),
    order('J3', '书页与银幕的茶点', '读书角和露天银幕旁都要摆上茶点。', 6, [crisp(10), crisp(9), square(10), square(9)]),
    order('J4', '东街巡游补给', '巡游队伍要出发啦，沿街分三样点心。', 6, [original(10), caramel(10), ball(10)]),
    order('J5', '压轴演出的后台', '后台还有一群人没吃，给他们送去吧。', 6, [stick(10), crisp(10), square(10)]),
    order('J6', '全街同桌的压轴宴', '六样点心摆上桌，给你留了正中间的座！', 6, [original(10), caramel(10), ball(10), stick(10), crisp(10), square(10)]),
];

// Retain earlier recipes for players who started with the old order book.
const priorNeeds: Partial<Record<string, Order['needs']>> = {
    R6: [original(8), ball(8)], B5: [original(8), caramel(8)],
    N5: [ball(6), original(6)], H5: [ball(6), caramel(6)],
    G4: [stick(7), caramel(8)], G5: [stick(6)],
    G6: [stick(8), caramel(8)], L6: [caramel(10), ball(9)],
    T7: [stick(7), original(6)], G7: [stick(7), caramel(6)],
    B6: [original(9), caramel(9)], D7: [stick(9), original(10)],
    L7: [caramel(10), crisp(10)], H7: [ball(10), caramel(10)],
    U8: [crisp(9, 2), original(9)], V7: [crisp(9), caramel(10)],
    V8: [crisp(10, 2), caramel(8)], Q6: [square(8), original(9)],
    Q8: [square(9), original(10)], Q9: [square(10, 2), original(9)],
};
export const priorOrders = secondOrders.map(o =>
    order(o.id, o.title, o.request, o.stage, priorNeeds[o.id] ?? o.needs));

// Each wave only adds orders. The normal customer chain is still checked
// separately. A player can follow either host without clearing the other one.
export const arrivals: { stage: number; after: string[]; ids: string[] }[] = [
    { stage: 2, after: ['N2', 'H2'], ids: ['N3', 'N4', 'H3', 'H4', 'L4', 'B4', 'R5', 'R6'] },
    { stage: 3, after: ['T2', 'G2'], ids: ['T3', 'T4', 'G3', 'G4', 'N5', 'H5'] },
    { stage: 3, after: ['T4', 'G4'], ids: ['T5', 'T6', 'G5', 'G6', 'F5', 'L5'] },
    { stage: 4, after: ['U2', 'V2'], ids: ['U3', 'U4', 'V3', 'V4', 'H6', 'L6'] },
    { stage: 4, after: ['U3', 'V3'], ids: ['N6', 'R7', 'F6', 'T8', 'G8'] },
    { stage: 5, after: ['Q2', 'U6', 'V6'], ids: ['Q3', 'Q4', 'B6', 'U7', 'V7'] },
    { stage: 5, after: ['Q4', 'U7', 'V7'], ids: ['Q5', 'Q6', 'F7', 'U8', 'V8'] },
    { stage: 5, after: ['Q6', 'U8', 'V8'], ids: ['Q7', 'Q8', 'U9', 'H7', 'B7'] },
    { stage: 5, after: ['Q8', 'U9'], ids: ['Q9', 'D7', 'L7'] },
];

const waveById = new Map<string, number>();
for (const wave of arrivals) {
    const index = arrivals.filter(row => row.stage === wave.stage).indexOf(wave) + 1;
    for (const id of wave.ids) waveById.set(id, index);
}
export function orderWave(id: string) { return waveById.get(id) ?? 0; }

export const orders = secondOrders.slice().sort((a, b) => Math.max(1, a.stage) - Math.max(1, b.stage) || orderWave(a.id) - orderWave(b.id));

export const regularCount = orders.filter(o => o.stage < productNames.length).length;
