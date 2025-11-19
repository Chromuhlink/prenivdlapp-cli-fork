const axios = require('axios');
const chalk = require('chalk');
const ora = require('ora');
const inquirer = require('inquirer');
const { downloadFile } = require('../utils/download');

async function downloadCosmos(url, basePath = 'resultdownload_preniv') {
  const spinner = ora(' Fetching Cosmos cluster data...').start();

  try {
    // Fetch the HTML page
    const response = await axios.get(url, {
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });

    const html = response.data;

    // Extract Next.js data from the HTML
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s);
    if (!nextDataMatch) {
      spinner.fail(chalk.red(' Failed to extract cluster data'));
      console.log(chalk.gray('   • Could not find data in the page'));
      return;
    }

    const nextData = JSON.parse(nextDataMatch[1]);
    const apolloState = nextData?.props?.pageProps?.initialApolloState;

    if (!apolloState) {
      spinner.fail(chalk.red(' Failed to extract Apollo state'));
      console.log(chalk.gray('   • Data structure not recognized'));
      return;
    }

    // Find the cluster data
    const clusterKey = Object.keys(apolloState).find(key => key.includes('Cluster:'));
    if (!clusterKey) {
      spinner.fail(chalk.red(' No cluster found'));
      console.log(chalk.gray('   • This URL may not contain a valid cluster'));
      return;
    }

    const cluster = apolloState[clusterKey];

    // Find elements in ROOT_QUERY
    const elementsKey = Object.keys(apolloState.ROOT_QUERY || {}).find(key =>
      key.startsWith('elements:') && key.includes(cluster.id)
    );

    if (!elementsKey) {
      spinner.fail(chalk.red(' No elements found'));
      console.log(chalk.gray('   • Could not find elements data'));
      return;
    }

    const elementsData = apolloState.ROOT_QUERY[elementsKey];
    const elementRefs = elementsData.items || [];

    if (elementRefs.length === 0) {
      spinner.fail(chalk.red(' No images found in cluster'));
      console.log(chalk.gray('   • The cluster appears to be empty'));
      return;
    }

    // Extract image data from elements
    const images = [];
    for (const elementRef of elementRefs) {
      const elementKey = elementRef.__ref;
      const element = apolloState[elementKey];

      if (element && element.image) {
        const imageData = element.image;

        if (imageData && imageData.url) {
          const caption = element.generatedCaption?.text || element.text || 'Untitled';

          images.push({
            url: imageData.url,
            width: imageData.width,
            height: imageData.height,
            caption: caption,
            id: element.id
          });
        }
      }
    }

    if (images.length === 0) {
      spinner.fail(chalk.red(' No images found'));
      console.log(chalk.gray('   • Could not extract image data from cluster'));
      return;
    }

    spinner.succeed(chalk.green(' Cosmos cluster data fetched successfully!'));
    console.log('');
    console.log(chalk.cyan(' Cluster Information:'));
    console.log(chalk.gray('   • ') + chalk.white(`Title: ${cluster.name || cluster.title || 'Untitled'}`));
    console.log(chalk.gray('   • ') + chalk.white(`Images found: ${images.length}`));
    if (cluster.owner && cluster.owner.__ref) {
      const ownerKey = cluster.owner.__ref;
      const owner = apolloState[ownerKey];
      if (owner) {
        console.log(chalk.gray('   • ') + chalk.white(`Owner: ${owner.username || owner.fullName || 'Unknown'}`));
      }
    }
    console.log('');

    // Present download options
    const downloadChoices = images.map((img, index) => {
      // Clean caption from HTML tags
      const cleanCaption = img.caption.replace(/<[^>]*>/g, '').trim();
      const shortCaption = cleanCaption.substring(0, 50) + (cleanCaption.length > 50 ? '...' : '');
      return {
        name: ` Image ${index + 1} - ${img.width}x${img.height} - ${shortCaption}`,
        value: img
      };
    });

    downloadChoices.push({
      name: chalk.green(` Download All Images (${images.length} total)`),
      value: 'all'
    });

    downloadChoices.push({
      name: chalk.gray(' Cancel'),
      value: 'cancel'
    });

    const { selectedDownload } = await inquirer.prompt([
      {
        type: 'list',
        name: 'selectedDownload',
        message: 'Select images to download:',
        choices: downloadChoices,
        pageSize: 15
      }
    ]);

    if (selectedDownload === 'cancel') {
      console.log(chalk.yellow('\n Download cancelled.'));
      return;
    }

    if (selectedDownload === 'all') {
      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        const downloadSpinner = ora(` Downloading image ${i + 1}/${images.length}...`).start();

        // Get high quality image with proper format
        const imageUrl = `${img.url}?format=jpg&w=2000`;
        const clusterName = (cluster.name || cluster.title || 'cluster').replace(/[^a-zA-Z0-9]/g, '_');
        const filename = `cosmos_${clusterName}_${img.id}.jpg`;

        await downloadFile(imageUrl, filename, downloadSpinner, basePath);
      }
    } else {
      const img = selectedDownload;
      const downloadSpinner = ora(' Downloading image...').start();

      const imageUrl = `${img.url}?format=jpg&w=2000`;
      const clusterName = (cluster.name || cluster.title || 'cluster').replace(/[^a-zA-Z0-9]/g, '_');
      const filename = `cosmos_${clusterName}_${img.id}.jpg`;

      await downloadFile(imageUrl, filename, downloadSpinner, basePath);
    }

  } catch (error) {
    spinner.fail(chalk.red(' Error fetching Cosmos cluster'));
    if (error.code === 'ECONNABORTED') {
      console.log(chalk.gray(' • Request timeout - please try again'));
    } else if (error.response) {
      console.log(chalk.gray(` • HTTP Error: ${error.response.status}`));
    } else if (error.request) {
      console.log(chalk.gray(' • Network error - please check your connection'));
    } else {
      console.log(chalk.gray(` • ${error.message}`));
    }
  }
}

module.exports = { downloadCosmos };
