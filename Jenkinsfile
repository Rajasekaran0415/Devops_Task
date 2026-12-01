// Declarative pipeline. Needs these Jenkins credentials (Manage Jenkins -> Credentials):
//   dockerhub-creds : Username with password  (Docker Hub username + ACCESS TOKEN, not your password)
//   ec2-ssh-key     : SSH Username with private key (user "deploy" + the private key of the deploy user)
//   ec2-host        : Secret text (public IP / Elastic IP / domain of the EC2 server)
//   slack-webhook   : Secret text (OPTIONAL, for notifications)
// Nothing secret is written in this file.

pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '10'))
  }

  triggers { githubPush() }            // started by the GitHub webhook

  tools { nodejs 'node-20' }           // Manage Jenkins -> Tools -> NodeJS installations (name: node-20)

  parameters {
    booleanParam(name: 'DEPLOY_TO_EC2', defaultValue: true, description: 'Untick to build and test only')
  }

  environment {
    DOCKERHUB_USER = 'your-dockerhub-username'   // CHANGE ME (a username is not a secret)
    IMAGE_NAME     = 'devops-intermediate'
    APP_DIR        = '/opt/devops-intermediate'
    SSH_OPTS       = '-o StrictHostKeyChecking=accept-new -o BatchMode=yes -o ConnectTimeout=15'
  }

  stages {

    stage('1. Checkout') {
      steps {
        checkout scm
        script {
          env.GIT_SHORT  = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
          env.IMAGE_TAG  = "${env.BUILD_NUMBER}-${env.GIT_SHORT}"
          env.IMAGE_REPO = "${env.DOCKERHUB_USER}/${env.IMAGE_NAME}"
          echo "Image will be ${env.IMAGE_REPO}:${env.IMAGE_TAG}"
        }
      }
    }

    stage('2. Install dependencies') {
      steps { sh 'node --version && npm --version && npm ci' }
    }

    stage('3. Build React app') {
      steps { sh 'npm run build' }
    }

    stage('4. Automated tests') {
      steps { sh 'npm test' }          // a failing test fails the build, so later stages never run
    }

    stage('5. Build Docker image') {
      steps {
        sh '''
          docker build \
            --build-arg VITE_BUILD_NUMBER="$BUILD_NUMBER" \
            --build-arg VITE_GIT_COMMIT="$GIT_SHORT" \
            --build-arg VITE_DEPLOYED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
            -t "$IMAGE_REPO:$IMAGE_TAG" -t "$IMAGE_REPO:latest" .
          docker run --rm "$IMAGE_REPO:$IMAGE_TAG" nginx -t    # smoke test: is the Nginx config valid?
        '''
      }
    }

    stage('6. Push to Docker Hub') {
      when { expression { params.DEPLOY_TO_EC2 } }
      steps {
        withCredentials([usernamePassword(credentialsId: 'dockerhub-creds', usernameVariable: 'DH_USER', passwordVariable: 'DH_TOKEN')]) {
          sh '''
            echo "$DH_TOKEN" | docker login -u "$DH_USER" --password-stdin
            docker push "$IMAGE_REPO:$IMAGE_TAG"
            docker push "$IMAGE_REPO:latest"
          '''
        }
      }
      post { always { sh 'docker logout || true' } }
    }

    stage('7. Deploy to EC2 (SSH)') {
      when { expression { params.DEPLOY_TO_EC2 } }
      steps {
        withCredentials([
          sshUserPrivateKey(credentialsId: 'ec2-ssh-key', keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER'),
          string(credentialsId: 'ec2-host', variable: 'EC2_HOST')
        ]) {
          script { env.DEPLOY_STARTED = 'true' }
          sh '''
            scp $SSH_OPTS -i "$SSH_KEY" docker-compose.yml scripts/deploy-remote.sh "$SSH_USER@$EC2_HOST:$APP_DIR/"
            ssh $SSH_OPTS -i "$SSH_KEY" "$SSH_USER@$EC2_HOST" \
              "chmod 750 $APP_DIR/deploy-remote.sh && $APP_DIR/deploy-remote.sh '$DOCKERHUB_USER' '$IMAGE_TAG'"
          '''
        }
      }
    }

    stage('8. Post-deployment health check') {
      when { expression { params.DEPLOY_TO_EC2 } }
      steps {
        withCredentials([string(credentialsId: 'ec2-host', variable: 'EC2_HOST')]) {
          sh '''
            for i in $(seq 1 10); do
              body=$(curl -fsS --max-time 5 "http://$EC2_HOST/health" || true)
              echo "attempt $i: $body"
              echo "$body" | grep -q '"status":"ok"' && exit 0
              sleep 5
            done
            echo "Health check failed after 10 attempts"; exit 1
          '''
        }
      }
    }
  }

  post {
    success { script { notify('SUCCESS') } }
    failure {
      script {
        if (env.DEPLOY_STARTED == 'true') {
          echo 'Deployment failed: trying to roll back to the previous version.'
          catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
            withCredentials([
              sshUserPrivateKey(credentialsId: 'ec2-ssh-key', keyFileVariable: 'SSH_KEY', usernameVariable: 'SSH_USER'),
              string(credentialsId: 'ec2-host', variable: 'EC2_HOST')
            ]) {
              sh 'ssh $SSH_OPTS -i "$SSH_KEY" "$SSH_USER@$EC2_HOST" "$APP_DIR/deploy-remote.sh rollback"'
            }
          }
        }
        notify('FAILURE')
      }
    }
    always { sh 'docker image prune -f || true' }
  }
}

// Optional Slack message. If the "slack-webhook" credential does not exist, the build is NOT affected.
def notify(String status) {
  try {
    withEnv(["MSG=${status}: ${env.JOB_NAME} #${env.BUILD_NUMBER} ${env.BUILD_URL}"]) {
      withCredentials([string(credentialsId: 'slack-webhook', variable: 'HOOK')]) {
        sh 'curl -sS -X POST -H "Content-type: application/json" --data "{\\"text\\":\\"$MSG\\"}" "$HOOK" || true'
      }
    }
  } catch (err) {
    echo "Notification skipped (${err.getMessage()}). See docs/JENKINS_SETUP.md to enable it."
  }
}
