pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '20'))
    }

    parameters {
        string(
            name: 'BRANCH',
            defaultValue: 'main',
            description: 'Git branch to build and deploy (e.g. main, develop, feature/xyz)'
        )
        choice(
            name: 'ACTION',
            choices: ['DEPLOY', 'ROLLBACK'],
            description: 'DEPLOY builds a new tagged image and keeps the last 5 tags. ROLLBACK switches to an existing tag.'
        )
        string(
            name: 'ROLLBACK_TAG',
            defaultValue: '',
            description: 'Tag to roll back to (e.g. build-12-a1b2c3d). Required only when ACTION = ROLLBACK.'
        )
        booleanParam(
            name: 'RUN_TESTS',
            defaultValue: true,
            description: 'Run backend Jest test suite in a temporary node:22-slim container before building'
        )
        booleanParam(
            name: 'RUN_DB_SETUP',
            defaultValue: false,
            description: 'Run safe idempotent DB schema setup (scripts/setupDb.js) after deploy'
        )
    }

    environment {
        REPO_URL              = 'https://github.com/Scaalable-dev/scaalable-official-backend.git'
        // Set to your Jenkins GitHub credential ID if the repo is private (leave blank if public)
        GITHUB_CREDENTIALS_ID = ''

        // Jenkins "Secret file" credential ID containing your production .env variables
        ENV_FILE_CRED_ID      = 'scaalable-backend-env'

        IMAGE_NAME            = 'scaalable-official-backend'
        CONTAINER_NAME        = 'scaalable-backend'
        DOCKER_NETWORK        = 'scaalable-net'
        HOST_PORT             = '5000'
        MAX_TAGS              = '5'
    }

    stages {
        stage('Validate Parameters') {
            steps {
                script {
                    if (params.ACTION == 'ROLLBACK' && !params.ROLLBACK_TAG?.trim()) {
                        error('ROLLBACK_TAG is required when ACTION is set to ROLLBACK.')
                    }
                    if (params.ACTION == 'DEPLOY' && !params.BRANCH?.trim()) {
                        error('BRANCH cannot be empty.')
                    }
                    if (params.ACTION == 'ROLLBACK') {
                        def tag = params.ROLLBACK_TAG.trim()
                        if (!(tag ==~ /^[a-zA-Z0-9._-]+$/)) {
                            error("Invalid ROLLBACK_TAG format: ${tag}")
                        }
                    }
                }
            }
        }

        stage('Checkout Branch') {
            when {
                expression { params.ACTION == 'DEPLOY' }
            }
            steps {
                script {
                    def remoteConfig = [url: env.REPO_URL]
                    if (env.GITHUB_CREDENTIALS_ID?.trim()) {
                        remoteConfig.credentialsId = env.GITHUB_CREDENTIALS_ID.trim()
                    }
                    checkout([
                        $class: 'GitSCM',
                        branches: [[name: "*/${params.BRANCH.trim()}"]],
                        userRemoteConfigs: [remoteConfig]
                    ])

                    env.SHORT_SHA = sh(
                        script: 'git rev-parse --short=7 HEAD',
                        returnStdout: true
                    ).trim()
                    env.DEPLOY_TAG = "build-${env.BUILD_NUMBER}-${env.SHORT_SHA}"
                    echo "Branch: ${params.BRANCH} | Commit: ${env.SHORT_SHA} | New Tag: ${env.IMAGE_NAME}:${env.DEPLOY_TAG}"
                }
            }
        }

        stage('Run Tests') {
            when {
                allOf {
                    expression { params.ACTION == 'DEPLOY' }
                    expression { params.RUN_TESTS == true }
                }
            }
            steps {
                sh '''
                    set -e
                    docker run --rm \
                        -v "$(pwd)/server:/app" \
                        -v scaalable_backend_test_nm:/app/node_modules \
                        -w /app \
                        -e NODE_ENV=test \
                        -e DB_NAME=career_management_test \
                        -e TEST_DB_NAME=career_management_test \
                        -e JWT_SECRET=ci_only_64_char_secret_key_for_isolated_jest_integration_tests_01 \
                        node:22-slim \
                        sh -c "npm ci && npm test"
                '''
            }
        }

        stage('Build Docker Image') {
            when {
                expression { params.ACTION == 'DEPLOY' }
            }
            steps {
                sh '''
                    set -e
                    docker build \
                        --tag "${IMAGE_NAME}:${DEPLOY_TAG}" \
                        --tag "${IMAGE_NAME}:latest" \
                        .
                '''
            }
        }

        stage('Deploy / Rollback Container') {
            steps {
                script {
                    if (params.ACTION == 'ROLLBACK') {
                        env.DEPLOY_TAG = params.ROLLBACK_TAG.trim()
                    }
                }
                withCredentials([file(credentialsId: env.ENV_FILE_CRED_ID, variable: 'ENV_FILE')]) {
                    sh '''
                        set -e

                        # Ensure target image tag exists before stopping the running container
                        if ! docker image inspect "${IMAGE_NAME}:${DEPLOY_TAG}" >/dev/null 2>&1; then
                            echo "ERROR: Image ${IMAGE_NAME}:${DEPLOY_TAG} not found locally!"
                            echo "Available tags:"
                            docker images "${IMAGE_NAME}" --format 'table {{.Tag}}\t{{.ID}}\t{{.CreatedSince}}'
                            exit 1
                        fi

                        # Ensure shared Docker network exists
                        docker network inspect "${DOCKER_NETWORK}" >/dev/null 2>&1 || docker network create "${DOCKER_NETWORK}"

                        # Remember previous running image for automatic rollback if healthcheck fails
                        PREV_IMAGE="$(docker inspect --format '{{.Config.Image}}' "${CONTAINER_NAME}" 2>/dev/null || true)"
                        echo "Previous image: ${PREV_IMAGE:-none}"
                        echo "Deploying image: ${IMAGE_NAME}:${DEPLOY_TAG}"

                        docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true

                        docker run -d \
                            --name "${CONTAINER_NAME}" \
                            --restart unless-stopped \
                            --network "${DOCKER_NETWORK}" \
                            --add-host=host.docker.internal:host-gateway \
                            -p "127.0.0.1:${HOST_PORT}:5000" \
                            --env-file "${ENV_FILE}" \
                            "${IMAGE_NAME}:${DEPLOY_TAG}"

                        # Verify container health (up to 30 seconds)
                        HEALTHY=0
                        i=1
                        while [ "$i" -le 15 ]; do
                            if curl -fsS "http://127.0.0.1:${HOST_PORT}/api/health" >/dev/null 2>&1; then
                                HEALTHY=1
                                break
                            fi
                            sleep 2
                            i=$((i + 1))
                        done

                        if [ "$HEALTHY" -ne 1 ]; then
                            echo "ERROR: Health check failed for ${IMAGE_NAME}:${DEPLOY_TAG}!"
                            docker logs --tail 50 "${CONTAINER_NAME}" || true
                            docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true

                            if [ -n "$PREV_IMAGE" ] && [ "$PREV_IMAGE" != "${IMAGE_NAME}:${DEPLOY_TAG}" ]; then
                                echo "Auto-rolling back to ${PREV_IMAGE}..."
                                docker run -d \
                                    --name "${CONTAINER_NAME}" \
                                    --restart unless-stopped \
                                    --network "${DOCKER_NETWORK}" \
                                    --add-host=host.docker.internal:host-gateway \
                                    -p "127.0.0.1:${HOST_PORT}:5000" \
                                    --env-file "${ENV_FILE}" \
                                    "${PREV_IMAGE}"
                            fi
                            exit 1
                        fi

                        echo "Health check passed for ${IMAGE_NAME}:${DEPLOY_TAG}!"
                    '''
                }
            }
        }

        stage('Run DB Schema Setup') {
            when {
                allOf {
                    expression { params.ACTION == 'DEPLOY' }
                    expression { params.RUN_DB_SETUP == true }
                }
            }
            steps {
                sh '''
                    set -e
                    docker exec "${CONTAINER_NAME}" node scripts/setupDb.js
                    docker exec "${CONTAINER_NAME}" node scripts/verifyDb.js
                '''
            }
        }

        stage('Keep Last 5 Image Tags') {
            when {
                expression { params.ACTION == 'DEPLOY' }
            }
            steps {
                sh '''
                    set -e
                    ACTIVE_TAG="$(docker inspect --format '{{.Config.Image}}' "${CONTAINER_NAME}" 2>/dev/null | sed 's/.*://')"

                    # Sort build-<number>-<sha> tags newest-first and remove anything beyond MAX_TAGS (5)
                    CUT_FROM=$((MAX_TAGS + 1))
                    docker images "${IMAGE_NAME}" --format '{{.Tag}}' \
                        | grep -E '^build-[0-9]+-[a-f0-9]+$' \
                        | sort -t- -k2,2nr \
                        | tail -n +"${CUT_FROM}" \
                        | while IFS= read -r old_tag; do
                            if [ -n "$old_tag" ] && [ "$old_tag" != "$ACTIVE_TAG" ]; then
                                echo "Removing old tag: ${IMAGE_NAME}:${old_tag}"
                                docker rmi "${IMAGE_NAME}:${old_tag}" || true
                            fi
                        done

                    docker image prune -f >/dev/null 2>&1 || true

                    echo "Remaining tags for ${IMAGE_NAME}:"
                    docker images "${IMAGE_NAME}" --format 'table {{.Tag}}\t{{.ID}}\t{{.CreatedSince}}\t{{.Size}}'
                '''
            }
        }
    }

    post {
        success {
            echo "SUCCESS: ${env.CONTAINER_NAME} is running ${env.IMAGE_NAME}:${env.DEPLOY_TAG}"
        }
        failure {
            echo "FAILED: Check console logs above (previous healthy container was auto-restored if available)."
        }
    }
}
