const puppeteer = require('puppeteer');
const fs = require('fs');

class CarPartScraper {
  constructor() {
    this.browser = null;
    this.page = null;
  }

  async init() {
    this.browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    this.page = await this.browser.newPage();
    
    // Set user agent to avoid detection
    await this.page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36');
    
    // Set viewport
    await this.page.setViewport({ width: 1366, height: 768 });
  }

  async searchPart(make, model, year, partName) {
    try {
      console.log(`Searching for ${year} ${make} ${model} ${partName}...`);
      
      // Navigate to car-part.com
      await this.page.goto('https://www.car-part.com/', { 
        waitUntil: 'networkidle2',
        timeout: 30000 
      });

      // Fill in the search form
      await this.page.waitForSelector('#year', { timeout: 10000 });
      
      // Select year
      await this.page.select('#year', year.toString());
      await this.page.waitForTimeout(1000);
      
      // Select make
      await this.page.select('#make', make.toUpperCase());
      await this.page.waitForTimeout(1000);
      
      // Select model
      await this.page.select('#model', model.toUpperCase());
      await this.page.waitForTimeout(1000);
      
      // Enter part name
      await this.page.type('#part', partName, { delay: 100 });
      
      // Click search button
      await this.page.click('input[type="submit"][value="Search"]');
      
      // Wait for results to load
      await this.page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 30000 });
      
      // Extract pricing data
      const results = await this.extractPricingData();
      
      if (results.length === 0) {
        console.log('No results found for this search.');
        return {
          make,
          model,
          year,
          partName,
          results: [],
          averagePrice: 0,
          priceRange: { min: 0, max: 0 },
          totalResults: 0
        };
      }
      
      // Calculate statistics
      const prices = results.map(r => r.price).filter(p => p > 0);
      const averagePrice = prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;
      const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
      const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
      
      return {
        make,
        model,
        year,
        partName,
        results,
        averagePrice: Math.round(averagePrice * 100) / 100,
        priceRange: { min: minPrice, max: maxPrice },
        totalResults: results.length
      };
      
    } catch (error) {
      console.error('Error searching for part:', error.message);
      return {
        make,
        model,
        year,
        partName,
        results: [],
        averagePrice: 0,
        priceRange: { min: 0, max: 0 },
        totalResults: 0,
        error: error.message
      };
    }
  }

  async extractPricingData() {
    try {
      // Wait for results table to load
      await this.page.waitForSelector('table', { timeout: 10000 });
      
      const results = await this.page.evaluate(() => {
        const rows = document.querySelectorAll('table tr');
        const data = [];
        
        for (let i = 1; i < rows.length; i++) { // Skip header row
          const row = rows[i];
          const cells = row.querySelectorAll('td');
          
          if (cells.length >= 4) {
            const partDescription = cells[0]?.textContent?.trim() || '';
            const priceText = cells[1]?.textContent?.trim() || '';
            const location = cells[2]?.textContent?.trim() || '';
            const phone = cells[3]?.textContent?.trim() || '';
            
            // Extract price from text (remove $ and convert to number)
            const priceMatch = priceText.match(/\$?([\d,]+\.?\d*)/);
            const price = priceMatch ? parseFloat(priceMatch[1].replace(/,/g, '')) : 0;
            
            if (price > 0) {
              data.push({
                description: partDescription,
                price: price,
                location: location,
                phone: phone,
                rawPriceText: priceText
              });
            }
          }
        }
        
        return data;
      });
      
      return results;
      
    } catch (error) {
      console.error('Error extracting pricing data:', error.message);
      return [];
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
    }
  }
}

// Usage function
async function searchCarPart(make, model, year, partName) {
  const scraper = new CarPartScraper();
  
  try {
    await scraper.init();
    const result = await scraper.searchPart(make, model, year, partName);
    
    console.log('\n--- SEARCH RESULTS ---');
    console.log(`Vehicle: ${year} ${make} ${model}`);
    console.log(`Part: ${partName}`);
    console.log(`Total Results: ${result.totalResults}`);
    
    if (result.totalResults > 0) {
      console.log(`Average Price: $${result.averagePrice}`);
      console.log(`Price Range: $${result.priceRange.min} - $${result.priceRange.max}`);
      
      console.log('\n--- INDIVIDUAL RESULTS ---');
      result.results.forEach((item, index) => {
        console.log(`${index + 1}. ${item.description}`);
        console.log(`   Price: $${item.price}`);
        console.log(`   Location: ${item.location}`);
        console.log(`   Phone: ${item.phone}`);
        console.log('');
      });
    } else {
      console.log('No results found.');
      if (result.error) {
        console.log(`Error: ${result.error}`);
      }
    }
    
    return result;
    
  } catch (error) {
    console.error('Script error:', error);
    return null;
  } finally {
    await scraper.close();
  }
}

// Export for use as module
module.exports = { CarPartScraper, searchCarPart };

// Command line usage
if (require.main === module) {
  const args = process.argv.slice(2);
  
  if (args.length !== 4) {
    console.log('Usage: node script.js <make> <model> <year> <part>');
    console.log('Example: node script.js Honda Civic 2015 "front bumper"');
    process.exit(1);
  }
  
  const [make, model, year, partName] = args;
  
  searchCarPart(make, model, year, partName)
    .then(() => {
      console.log('Search completed.');
      process.exit(0);
    })
    .catch(error => {
      console.error('Error:', error);
      process.exit(1);
    });
}

// Additional utility functions
function saveResultsToFile(results, filename) {
  const data = JSON.stringify(results, null, 2);
  fs.writeFileSync(filename, data);
  console.log(`Results saved to ${filename}`);
}

function loadResultsFromFile(filename) {
  try {
    const data = fs.readFileSync(filename, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error loading results:', error.message);
    return null;
  }
}

// Batch search function
async function batchSearch(searches) {
  const scraper = new CarPartScraper();
  await scraper.init();
  
  const results = [];
  
  for (const search of searches) {
    const { make, model, year, partName } = search;
    const result = await scraper.searchPart(make, model, year, partName);
    results.push(result);
    
    // Add delay between searches to be respectful
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  
  await scraper.close();
  return results;
}

// Example batch search
const exampleBatchSearches = [
  { make: 'Honda', model: 'Civic', year: 2015, partName: 'front bumper' },
  { make: 'Honda', model: 'Civic', year: 2015, partName: 'headlight' },
  { make: 'Toyota', model: 'Camry', year: 2018, partName: 'door' }
];

// Uncomment to run batch search
// batchSearch(exampleBatchSearches).then(results => {
//   console.log('Batch search completed');
//   saveResultsToFile(results, 'batch_results.json');
// });