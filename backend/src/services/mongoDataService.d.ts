declare class MongoDataService {
  constructor();
  getProducts(filters?: any): Promise<any[]>;
  getProductById(id: string): Promise<any>;
  getProductBySku(sku: string): Promise<any>;
  getProductCount(): Promise<number>;
  getUsers(): Promise<any[]>;
  getUserById(id: string): Promise<any>;
  getUserByPhone(phone: string): Promise<any>;
  getUserByTelegramId(telegramId: string): Promise<any>;
  createUser(userData: any): Promise<any>;
  updateUser(id: string, updateData: any): Promise<any>;
  getOrders(filters?: any): Promise<any[]>;
  getOrderById(id: string): Promise<any>;
  getOrderByInvoice(invoiceNumber: string): Promise<any>;
  createOrder(orderData: any): Promise<any>;
  updateOrder(id: string, updateData: any): Promise<any>;
  getSettings(): Promise<any>;
  updateSettings(settingsData: any): Promise<any>;
  getWifiBatches(): Promise<any[]>;
  getManualInventory(): Promise<any>;
  updateManualInventory(inventoryData: any): Promise<any>;
  getPromos(): Promise<any[]>;
}

declare const mongoDataService: MongoDataService;
export { MongoDataService, mongoDataService };
