const { Telegraf } = require('telegraf');
const { createClient } = require('@supabase/supabase-js');
const axios = require('axios');

// Configuration
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY;
const VPN_API_BASE = 'http://51.194.215.156:9299';

// Initialize
const bot = new Telegraf(BOT_TOKEN);
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Helper: Get or create user
async function getOrCreateUser(ctx) {
  const telegramId = ctx.from.id;
  const { data: user, error } = await supabase
    .from('bot_users')
    .select('*')
    .eq('telegram_id', telegramId)
    .single();

  if (!user) {
    const { data: newUser, error: createError } = await supabase
      .from('bot_users')
      .insert({
        telegram_id: telegramId,
        username: ctx.from.username,
        full_name: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' '),
        balance: 0
      })
      .select()
      .single();
    return newUser;
  }
  return user;
}

// Start command
bot.command('start', async (ctx) => {
  await getOrCreateUser(ctx);

  const keyboard = {
    reply_markup: {
      keyboard: [
        ['🛒 خرید اکانت', '💼 موجودی من'],
        ['📁 اکانت‌های من', '👤 پروفایل'],
        ['📞 پشتیبانی']
      ],
      resize_keyboard: true
    }
  };

  await ctx.reply(
    `سلام ${ctx.from.first_name}! 👋\n\n` +
    `به ربات فروش VPN خوش آمدید!\n\n` +
    `از منو زیر انتخاب کنید:`,
    keyboard
  );
});

// Profile
bot.hears('👤 پروفایل', async (ctx) => {
  const user = await getOrCreateUser(ctx);

  await ctx.reply(
    `👤 پروفایل شما\n\n` +
    `🆔 آیدی: ${user.telegram_id}\n` +
    `👤 نام: ${user.full_name || 'نامشخص'}\n` +
    `💰 موجودی: ${Number(user.balance).toLocaleString('fa-IR')} تومان`
  );
});

// Balance
bot.hears('💼 موجودی من', async (ctx) => {
  const user = await getOrCreateUser(ctx);

  await ctx.reply(
    `💰 موجودی شما: ${Number(user.balance).toLocaleString('fa-IR')} تومان\n\n` +
    `برای افزایش موجودی با پشتیبانی تماس بگیرید.`
  );
});

// Show plans
bot.hears('🛒 خرید اکانت', async (ctx) => {
  const { data: plans } = await supabase
    .from('vpn_plans')
    .select('*')
    .eq('is_active', true);

  if (!plans || plans.length === 0) {
    return ctx.reply('متأسفانه پلانی در دسترس نیست.');
  }

  const user = await getOrCreateUser(ctx);

  const buttons = plans.map(plan => [{
    text: `${plan.name} - ${Number(plan.price).toLocaleString('fa-IR')} تومان`,
    callback_data: `buy_${plan.id}`
  }]);

  await ctx.reply(
    '📋 لیست پلان‌های موجود:\n\n' +
    plans.map(p => `• ${p.name}: ${Number(p.price).toLocaleString('fa-IR')} تومان (${p.duration_days} روز)`).join('\n') +
    `\n\n💰 موجودی شما: ${Number(user.balance).toLocaleString('fa-IR')} تومان\n\n` +
    'یکی را انتخاب کنید:',
    {
      reply_markup: {
        inline_keyboard: buttons
      }
    }
  );
});

// Handle purchase
bot.action(/buy_(\d+)/, async (ctx) => {
  const planId = parseInt(ctx.match[1]);
  const user = await getOrCreateUser(ctx);

  const { data: plan } = await supabase
    .from('vpn_plans')
    .select('*')
    .eq('id', planId)
    .single();

  if (!plan) {
    return ctx.answerCbQuery('پلان یافت نشد!');
  }

  const price = Number(plan.price);

  if (Number(user.balance) < price) {
    return ctx.answerCbQuery(`موجودی کافی نیست! نیاز به ${price.toLocaleString('fa-IR')} تومان دارید.`);
  }

  await ctx.answerCbQuery('در حال پردازش...');

  // Generate unique public key
  const publicKey = `user_${user.telegram_id}_plan_${planId}_${Date.now()}`;

  try {
    // Create VPN config via external API
    const createResponse = await axios.get(`${VPN_API_BASE}/create`, {
      params: { publicKey }
    });

    // Deduct balance
    await supabase
      .from('bot_users')
      .update({ balance: Number(user.balance) - price })
      .eq('telegram_id', user.telegram_id);

    // Calculate expiry
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + plan.duration_days);

    // Save VPN file
    await supabase
      .from('vpn_files')
      .insert({
        public_key: publicKey,
        owner_telegram_id: user.telegram_id,
        price: price,
        expires_at: expiresAt.toISOString(),
        is_active: true
      });

    // Record transaction
    await supabase
      .from('transactions')
      .insert({
        telegram_id: user.telegram_id,
        amount: -price,
        type: 'purchase',
        description: `خرید ${plan.name}`,
        reference_id: publicKey
      });

    // Send config to user
    const configLink = createResponse.data?.config || createResponse.data?.link || publicKey;

    await ctx.reply(
      `✅ خرید موفق!\n\n` +
      `📦 پلان: ${plan.name}\n` +
      `💰 مبلغ: ${price.toLocaleString('fa-IR')} تومان\n` +
      `⏰ تاریخ انقضا: ${expiresAt.toLocaleDateString('fa-IR')}\n\n` +
      `🔗 لینک کانفیگ:\n<code>${configLink}</code>\n\n` +
      `این لینک را کپی کنید.`,
      { parse_mode: 'HTML' }
    );

  } catch (error) {
    console.error('Purchase error:', error.message);
    await ctx.reply(
      '❌ خطا در ایجاد اکانت!\n' +
      'لطفاً با پشتیبانی تماس بگیرید.'
    );
  }
});

// My accounts
bot.hears('📁 اکانت‌های من', async (ctx) => {
  const user = await getOrCreateUser(ctx);

  const { data: files } = await supabase
    .from('vpn_files')
    .select('*')
    .eq('owner_telegram_id', user.telegram_id)
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  if (!files || files.length === 0) {
    return ctx.reply('شما اکانت فعالی ندارید.');
  }

  let message = '📁 اکانت‌های شما:\n\n';

  for (const file of files) {
    const isExpired = new Date(file.expires_at) < new Date();
    const status = isExpired ? '🔴 منقضی' : '🟢 فعال';
    const daysLeft = Math.ceil((new Date(file.expires_at) - new Date()) / (1000 * 60 * 60 * 24));

    message += `${status}\n`;
    message += `🔑 کد: ${file.public_key}\n`;
    if (!isExpired) message += `⏰ ${daysLeft} روز باقیمانده\n`;
    message += `\n`;
  }

  await ctx.reply(message);
});

// Support
bot.hears('📞 پشتیبانی', async (ctx) => {
  await ctx.reply(
    '📞 پشتیبانی\n\n' +
    'برای سوالات و مشکلات خود با آی‌دی زیر تماس بگیرید:\n' +
    '@your_support_username'
  );
});

// Admin: Add balance
bot.command('addbalance', async (ctx) => {
  // Simple admin check (you should replace this with actual admin check)
  const ADMIN_IDS = process.env.ADMIN_IDS ? process.env.ADMIN_IDS.split(',') : [];

  if (!ADMIN_IDS.includes(ctx.from.id.toString())) {
    return ctx.reply('شما دسترسی ادمین ندارید.');
  }

  const args = ctx.message.text.split(' ');
  if (args.length < 3) {
    return ctx.reply('استفاده: /addbalance [telegram_id] [مبلغ]');
  }

  const targetId = parseInt(args[1]);
  const amount = parseFloat(args[2]);

  const { data: targetUser } = await supabase
    .from('bot_users')
    .select('*')
    .eq('telegram_id', targetId)
    .single();

  if (!targetUser) {
    return ctx.reply('کاربر یافت نشد.');
  }

  const newBalance = Number(targetUser.balance) + amount;

  await supabase
    .from('bot_users')
    .update({ balance: newBalance })
    .eq('telegram_id', targetId);

  await supabase
    .from('transactions')
    .insert({
      telegram_id: targetId,
      amount: amount,
      type: 'charge',
      description: 'افزایش موجودی توسط ادمین'
    });

  await ctx.reply(
    `✅ موجودی اضافه شد!\n` +
    `کاربر: ${targetUser.full_name || targetId}\n` +
    `مبلغ: ${amount.toLocaleString('fa-IR')} تومان\n` +
    `موجودی جدید: ${newBalance.toLocaleString('fa-IR')} تومان`
  );
});

// Admin: Remove config
bot.command('removeconfig', async (ctx) => {
  const ADMIN_IDS = process.env.ADMIN_IDS ? process.env.ADMIN_IDS.split(',') : [];

  if (!ADMIN_IDS.includes(ctx.from.id.toString())) {
    return ctx.reply('شما دسترسی ادمین ندارید.');
  }

  const args = ctx.message.text.split(' ');
  if (args.length < 2) {
    return ctx.reply('استفاده: /removeconfig [public_key]');
  }

  const publicKey = args[1];

  try {
    await axios.get(`${VPN_API_BASE}/remove`, {
      params: { publicKey }
    });

    await supabase
      .from('vpn_files')
      .update({ is_active: false })
      .eq('public_key', publicKey);

    await ctx.reply(`✅ کانفیگ ${publicKey} حذف شد.`);
  } catch (error) {
    await ctx.reply('❌ خطا در حذف کانفیگ.');
  }
});

// Start bot
bot.launch();

console.log('🤖 Bot started!');

// Enable graceful stop
process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
