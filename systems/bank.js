// systems/bank.js - Banking System for Modern Life: Idle RPG

// วงเงินกู้ตาม tier งาน
const LOAN_LIMITS = {
    0: 0,        // ว่างงาน - กู้ไม่ได้
    1: 5000,     // เด็กฝึกงาน/ฟรีแลนซ์
    2: 20000,    // พนักงาน
    3: 50000,    // พนักงานอาวุโส
    4: 150000,   // ผู้จัดการ
    5: 500000,   // ผู้อำนวยการ
    6: 2000000   // CEO
};

export class BankSystem {
    constructor(game) {
        this.game = game;
        this.balance = 0; // เงินในบัญชี
        this.loan = 0; // หนี้สินปัจจุบัน
        this.interestRate = 0.001; // 0.1% ดอกเบี้ยเงินฝากต่อวัน
        this.loanInterestRate = 0.002; // 0.2% ดอกเบี้ยเงินกู้ต่อวัน
        this.insurance = { id: 'none', name: 'ไม่มีประกัน', cost: 0, cover: 0, comp: 0 };
    }

    load(data) {
        if (data) {
            this.balance = data.balance || 0;
            this.loan = data.loan || 0;

            // Safe Load for Insurance
            const defaultIns = { id: 'none', name: 'ไม่มีประกัน', cost: 0, cover: 0, comp: 0 };
            this.insurance = { ...defaultIns, ...(data.insurance || {}) };

            // Re-hydrate name if missing (migration fix)
            if (!this.insurance.name && this.insurance.id !== 'none') {
                const plans = this.getInsurancePlans();
                if (plans[this.insurance.id]) {
                    this.insurance.name = plans[this.insurance.id].name;
                }
            }
        }
    }

    // ฝากเงิน
    deposit(amount) {
        if (amount <= 0) return false;

        if (!this.game.player.spendMoney(amount)) {
            this.game.ui.showToast('เงินสดไม่พอฝาก!');
            return false;
        }

        this.balance += amount;
        this.game.ui.log(`🏦 ฝากเงิน +${amount}฿ (ยอดคงเหลือ: ${Math.floor(this.balance)}฿)`);
        this.game.sound?.playClick();
        this.game.saveSystem.save();

        return true;
    }

    // ถอนเงิน
    withdraw(amount) {
        if (amount <= 0) return false;

        if (this.balance < amount) {
            this.game.ui.showToast('เงินในบัญชีไม่พอ!');
            return false;
        }

        this.balance -= amount;
        this.game.player.addMoney(amount);
        this.game.ui.log(`🏦 ถอนเงิน -${amount}฿ (ยอดคงเหลือ: ${Math.floor(this.balance)}฿)`);
        this.game.sound?.playClick();
        this.game.saveSystem.save();

        return true;
    }

    // คำนวณวงเงินกู้ตาม tier งาน
    getLoanLimit() {
        const currentJob = this.game.jobSystem.currentJob;
        const tier = currentJob ? currentJob.tier : 0;
        return LOAN_LIMITS[tier] || 0;
    }

    // คำนวณวงเงินกู้ที่เหลือ
    getAvailableLoan() {
        return Math.max(0, this.getLoanLimit() - this.loan);
    }

    // กู้เงิน
    takeLoan(amount) {
        if (amount <= 0) return false;

        const available = this.getAvailableLoan();
        if (amount > available) {
            this.game.ui.showToast(`กู้ได้สูงสุด ${available}฿ เท่านั้น!`);
            return false;
        }

        this.loan += amount;
        this.game.player.addMoney(amount);
        this.game.ui.log(`💳 กู้เงิน ${amount}฿ (หนี้รวม: ${Math.floor(this.loan)}฿)`);
        this.game.sound?.playClick();
        this.game.saveSystem.save();

        return true;
    }

    // ชำระคืนเงินกู้
    repayLoan(amount) {
        if (amount <= 0 || this.loan <= 0) return false;

        const repayAmount = Math.min(amount, this.loan);

        if (!this.game.player.spendMoney(repayAmount)) {
            this.game.ui.showToast('เงินสดไม่พอชำระ!');
            return false;
        }

        this.loan -= repayAmount;
        this.game.ui.log(`💳 ชำระหนี้ ${repayAmount}฿ (หนี้คงเหลือ: ${Math.floor(this.loan)}฿)`);
        this.game.sound?.playClick();
        this.game.saveSystem.save();

        return true;
    }

    // --- LIFE INSURANCE SYSTEM ---
    getInsurancePlans() {
        return {
            'none': { id: 'none', name: 'ไม่มีประกัน', cost: 0, cover: 0, comp: 0, desc: '-' },
            'basic': { id: 'basic', name: 'ประกันพื้นฐาน (Basic)', cost: 50, cover: 0.5, comp: 0, desc: 'คุ้มครองค่ารักษา 50%' },
            'premium': { id: 'premium', name: 'ประกันพรีเมียม (Premium)', cost: 150, cover: 1.0, comp: 500, desc: 'รักษาฟรี + ชดเชย 500฿' }
        };
    }

    buyInsurance(planId) {
        const plans = this.getInsurancePlans();
        if (!plans[planId]) return false;

        if (planId === 'none') {
            return this.cancelInsurance();
        }

        // Check if already has same plan
        if (this.insurance && this.insurance.id === planId) {
            return false;
        }

        // Immediate first deduction? No, deduct at day start (daily expense).
        this.insurance = {
            id: planId,
            ...plans[planId]
        };

        this.game.ui.log(`🏥 สมัคร${plans[planId].name} สำเร็จ! หัก ${plans[planId].cost}฿/วัน`);
        this.game.ui.showToast('สมัครประกันชีวิตเรียบร้อย');
        this.game.sound?.playSuccess();
        this.game.saveSystem.save();
        return true;
    }

    cancelInsurance() {
        if (!this.insurance || this.insurance.id === 'none') return false;
        this.insurance = { id: 'none', ...this.getInsurancePlans()['none'] };
        this.game.ui.log('🏥 ยกเลิกประกันชีวิตแล้ว');
        this.game.saveSystem.save();
        return true;
    }

    processInsuranceDaily() {
        if (!this.insurance || this.insurance.id === 'none') return;

        const cost = this.insurance.cost;
        if (cost > 0) {
            // Try auto-deduct from bank first? 
            // The prompt implied deducting along with rent. Rent is usually cash.
            // Let's deduct from Bank Balance first (convenience), then Cash if bank empty.

            let paid = false;

            // Try Bank
            if (this.balance >= cost) {
                this.balance -= cost;
                paid = true;
                this.game.ui.log(`🏥 ค่าเบี้ยประกัน -${cost}฿ (หักจากบัญชี)`);
            }
            // Try Cash
            else if (this.game.player.money >= cost) {
                this.game.player.spendMoney(cost);
                paid = true;
                this.game.ui.log(`🏥 ค่าเบี้ยประกัน -${cost}฿ (หักจากกระเป๋า)`);
            }

            if (!paid) {
                this.cancelInsurance();
                this.game.ui.showEventModal({
                    title: '⚠️ ประกันถูกยกเลิก!',
                    desc: 'เงินไม่พอจ่ายค่าเบี้ยประกันรายวัน ระบบจึงทำการยกเลิกกรมธรรม์อัตโนมัติ',
                    effects: {}
                });
            }
        }
    }

    // ใช้เงินจากบัญชี (สำหรับซื้อหุ้น)
    spendFromBank(amount) {
        if (this.balance >= amount) {
            this.balance -= amount;
            return true;
        }
        return false;
    }

    // Process Daily Interest (Called by main loop)
    processDaily() {
        if (this.balance > 0) {
            const interest = Math.floor(this.balance * this.interestRate);
            if (interest > 0) {
                this.balance += interest;
                this.game.ui.log(`📈/🏦 ดอกเบี้ยเงินฝาก +${interest}฿`);
            }
        }

        if (this.loan > 0) {
            const interest = Math.ceil(this.loan * this.loanInterestRate);
            if (interest > 0) {
                this.loan += interest;
                this.game.ui.log(`💸 ดอกเบี้ยเงินกู้เพิ่มขึ้น +${interest}฿`);
            }
        }

        // Process Insurance
        this.processInsuranceDaily();
    }

    // Spend from bank balance directly (For Stocks/Investments)
    spendFromBank(amount) {
        if (amount <= 0) return false;
        if (this.balance < amount) return false;

        this.balance -= amount;
        return true;
    }

    // Add to bank balance directly (For Dividends/Stock Sales)
    addToBank(amount) {
        if (amount <= 0) return;
        this.balance += amount;
    }

    // เช็คว่ามีหนี้ไหม
    hasDebt() {
        return this.loan > 0;
    }

    toJSON() {
        return {
            balance: this.balance,
            loan: this.loan,
            insurance: this.insurance
        };
    }
}

