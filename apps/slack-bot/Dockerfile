FROM node:18-alpine

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY apps/slack-bot/package*.json ./

# Install dependencies
RUN npm install

# Copy source code
COPY apps/slack-bot/ .

# Expose port (if needed)
EXPOSE 3000

# Start the bot
CMD ["npm", "start"]
